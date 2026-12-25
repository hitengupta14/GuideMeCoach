import { createUser, noContext, request, webhookRequest } from './helpers'
import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { after, afterEach, mock, test } from 'node:test'
import { eq, sql } from 'drizzle-orm'
import { client, db } from '@/db'
import { entitlements, subscriptionHistory, users } from '@/db/schema'
import { paymentOrders, payments, paymentWebhookEvents } from '@/db/schema-mobile'
import { activatePayment, razorpayGateway, reconcilePayments, recordPaymentOrder } from '@/lib/payments'
import type { PlanType } from '@/lib/pricing'
import { POST as webhook } from '@/app/api/webhooks/razorpay/route'
import { POST as verify } from '@/app/api/v1/subscription/verify/route'

const PRICE: Record<PlanType, number> = { premium: 29900, 'premium-yearly': 249900 }
const unreachable = async (): Promise<never> => {
  throw new Error('network down')
}
const offline = { fetchPayment: unreachable, fetchOrder: unreachable, fetchOrderPayments: unreachable, refundPayment: unreachable }

afterEach(() => mock.restoreAll())
after(() => client.end())

async function order(planType: PlanType = 'premium', userId?: string) {
  const owner = userId ?? (await createUser()).id
  const orderId = `order_${randomUUID()}`
  await recordPaymentOrder({ userId: owner, razorpayOrderId: orderId, planType, amountMinor: PRICE[planType], currency: 'INR' })
  const payment = {
    id: `pay_${randomUUID()}`, order_id: orderId, status: 'captured', amount: PRICE[planType], currency: 'INR', method: 'upi',
  }
  return { userId: owner, orderId, payment }
}
const event = (type: string, payment: object) => ({ event: type, payload: { payment: { entity: payment } } })
const premium = async (userId: string) =>
  (await db.select().from(entitlements).where(eq(entitlements.userId, userId)))[0]
const monthsAway = (date: Date) => Math.round((date.getTime() - Date.now()) / (30.4 * 86_400_000))

test('a captured payment turns on the plan that was ordered', async () => {
  const { userId, payment } = await order('premium-yearly')
  const res = await webhook(webhookRequest(event('payment.captured', payment)), noContext)
  assert.equal(res.status, 200)
  assert.equal(monthsAway((await premium(userId)).endsAt!), 12)
  const [user] = await db.select().from(users).where(eq(users.id, userId))
  assert.equal(user.isPremium, true)
  assert.equal(user.billingCountry, 'IN')
})

test('notes on the payment cannot upgrade a monthly order to yearly', async () => {
  const { userId, payment } = await order('premium')
  const forged = { ...payment, notes: { userId, planType: 'premium-yearly' } }
  await webhook(webhookRequest(event('payment.captured', forged)), noContext)
  assert.equal(monthsAway((await premium(userId)).endsAt!), 1)
})

for (const [name, change, reason] of [
  ['amount', { amount: 100 }, /Amount or currency/],
  ['currency', { currency: 'USD' }, /Amount or currency/],
] as const) {
  test(`a payment with the wrong ${name} grants nothing and is flagged`, async () => {
    const { userId, payment } = await order()
    const id = randomUUID()
    const res = await webhook(webhookRequest(event('payment.captured', { ...payment, ...change }), id), noContext)
    assert.equal(res.status, 200)
    assert.equal(await premium(userId), undefined)
    const [row] = await db.select().from(paymentWebhookEvents).where(eq(paymentWebhookEvents.eventId, id))
    assert.equal(row.status, 'rejected')
    assert.match(row.reason!, reason)
  })
}

test('an authorized payment grants nothing until Razorpay reports it captured', async () => {
  const { userId, payment } = await order()
  const fetch = mock.method(razorpayGateway, 'fetchPayment', async () => ({ ...payment, status: 'authorized' }))
  await webhook(webhookRequest(event('payment.authorized', payment)), noContext)
  assert.equal(await premium(userId), undefined)

  fetch.mock.mockImplementation(async () => payment)
  await webhook(webhookRequest(event('payment.authorized', payment)), noContext)
  assert.ok(await premium(userId))
})

test('a failure returns 500, is recorded, and the retry grants access once', async () => {
  const { userId, payment } = await order()
  const id = randomUUID()
  await db.execute(sql.raw(`
    create function fail_payment() returns trigger language plpgsql as $$ begin raise exception 'disk full'; end $$;
    create trigger fail_payment before insert on payments for each row
      when (new.razorpay_payment_id = '${payment.id}') execute function fail_payment();`))
  try {
    const res = await webhook(webhookRequest(event('payment.captured', payment), id), noContext)
    assert.equal(res.status, 500)
    assert.equal(await premium(userId), undefined)
    const [failed] = await db.select().from(paymentWebhookEvents).where(eq(paymentWebhookEvents.eventId, id))
    assert.equal(failed.status, 'failed')
  } finally {
    await db.execute(sql.raw('drop trigger fail_payment on payments; drop function fail_payment()'))
  }

  const retry = await webhook(webhookRequest(event('payment.captured', payment), id), noContext)
  assert.equal(retry.status, 200)
  assert.equal(monthsAway((await premium(userId)).endsAt!), 1)
  const [row] = await db.select().from(paymentWebhookEvents).where(eq(paymentWebhookEvents.eventId, id))
  assert.equal(row.status, 'processed')
  assert.equal(row.attempts, 2)
})

test('the same payment arriving many times at once is applied once', async () => {
  const { userId, payment } = await order()
  const results = await Promise.all(Array.from({ length: 6 }, () => activatePayment(payment, offline)))
  assert.equal(results.filter((r) => r.outcome === 'applied').length, 1)
  assert.equal(results.filter((r) => r.outcome === 'already_applied').length, 5)
  assert.equal((await db.select().from(payments).where(eq(payments.userId, userId))).length, 1)
  assert.equal((await db.select().from(subscriptionHistory).where(eq(subscriptionHistory.userId, userId))).length, 1)
})

test('one order cannot be paid for twice', async () => {
  const { userId, payment } = await order()
  const results = await Promise.all([
    activatePayment(payment, offline),
    activatePayment({ ...payment, id: `pay_${randomUUID()}` }, offline),
  ])
  assert.deepEqual(results.map((r) => r.outcome).sort(), ['applied', 'rejected'])
  assert.equal(monthsAway((await premium(userId)).endsAt!), 1)
})

test('two different purchases at once both add their time', async () => {
  const a = await order('premium')
  const b = await order('premium', a.userId)
  await Promise.all([activatePayment(a.payment, offline), activatePayment(b.payment, offline)])
  assert.equal(monthsAway((await premium(a.userId)).endsAt!), 2)
})

test('an order from before this release is recovered from Razorpay', async () => {
  const user = await createUser()
  const orderId = `order_${randomUUID()}`
  const payment = { id: `pay_${randomUUID()}`, order_id: orderId, status: 'captured', amount: 41500, currency: 'INR' }
  const fetchOrder = async () => ({ id: orderId, amount: 41500, currency: 'INR', notes: { userId: user.id, planType: 'premium' } })
  assert.equal((await activatePayment(payment, { ...offline, fetchOrder })).outcome, 'applied')
})

test('an old order at a price we never charged is refused', async () => {
  const user = await createUser()
  const orderId = `order_${randomUUID()}`
  const payment = { id: `pay_${randomUUID()}`, order_id: orderId, status: 'captured', amount: 100, currency: 'INR' }
  const fetchOrder = async () => ({ id: orderId, amount: 100, currency: 'INR', notes: { userId: user.id, planType: 'premium-yearly' } })
  assert.equal((await activatePayment(payment, { ...offline, fetchOrder })).outcome, 'rejected')
  assert.equal(await premium(user.id), undefined)
})

test('an unknown order is retried while Razorpay is unreachable', async () => {
  const payment = { id: 'pay_x', order_id: `order_${randomUUID()}`, status: 'captured', amount: 29900, currency: 'INR' }
  await assert.rejects(activatePayment(payment, offline), /network down/)
})

test('reconciliation activates a paid order whose webhook never arrived', async () => {
  const lost = await order()
  const unpaid = await order()
  const old = new Date(Date.now() - 60 * 60_000)
  for (const o of [lost, unpaid]) {
    await db.update(paymentOrders).set({ createdAt: old }).where(eq(paymentOrders.razorpayOrderId, o.orderId))
  }
  const fetchOrderPayments = async (id: string) => (id === lost.orderId ? [lost.payment] : [])
  const summary = await reconcilePayments({ ...offline, fetchOrderPayments })
  assert.equal(summary.activated, 1)
  assert.ok(await premium(lost.userId))
  assert.equal(await premium(unpaid.userId), undefined)
})

test('a forged webhook signature is refused', async () => {
  const { userId, payment } = await order()
  const req = webhookRequest(event('payment.captured', payment))
  req.headers.set('x-razorpay-signature', '0'.repeat(64))
  assert.equal((await webhook(req, noContext)).status, 400)
  assert.equal(await premium(userId), undefined)
})

test('checkout verification uses Razorpay data and only works for the buyer', async () => {
  const { userId, orderId, payment } = await order()
  const signature = createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!).update(`${orderId}|${payment.id}`).digest('hex')
  const body = { razorpay_order_id: orderId, razorpay_payment_id: payment.id, razorpay_signature: signature, planType: 'premium-yearly' }
  const fetch = mock.method(razorpayGateway, 'fetchPayment', unreachable)

  const pending = await verify(await request('/api/v1/subscription/verify', { userId, body }), noContext)
  assert.equal(pending.status, 202)
  assert.equal(await premium(userId), undefined)

  fetch.mock.mockImplementation(async () => payment)
  const stranger = await createUser()
  const denied = await verify(await request('/api/v1/subscription/verify', { userId: stranger.id, body }), noContext)
  assert.equal(denied.status, 404)

  const ok = await verify(await request('/api/v1/subscription/verify', { userId, body }), noContext)
  assert.equal((await ok.json()).data.activated, true)
  assert.equal(monthsAway((await premium(userId)).endsAt!), 1)
})
