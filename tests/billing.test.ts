// Stage 7 billing: one price list (PAY-08), passes (PAY-07), refunds and disputes (PAY-06),
// receipts (PAY-10) and the admin revenue view (ADM-03).
import { createUser, noContext, request, webhookRequest } from './helpers'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { client, db } from '@/db'
import { entitlements, notificationPreferences, subscriptionHistory, users } from '@/db/schema'
import { billingReminders, paymentAdjustments, payments } from '@/db/schema-mobile'
import { decidePricing } from '@/lib/pricing'
import { formatMoney, planOffers, yearlySavingPercent } from '@/lib/plans'
import { GET as plansRoute } from '@/app/api/v1/subscription/plans/route'
import { POST as cancelRoute } from '@/app/api/v1/subscription/cancel/route'
import { POST as oldCancelRoute } from '@/app/api/user/subscription/cancel/route'
import { GET as statusRoute } from '@/app/api/v1/subscription/status/route'
import { GET as reminderCron } from '@/app/api/cron/subscription-expiry/route'

import { randomUUID } from 'node:crypto'
import { activatePayment, recordPaymentOrder } from '@/lib/payments'
import { startRefund } from '@/lib/payment-adjustments'
import { POST as webhook } from '@/app/api/webhooks/razorpay/route'
import { POST as adminRefund } from '@/app/api/admin/payments/[paymentId]/refund/route'
import { GET as receipt } from '@/app/api/v1/subscription/invoices/[paymentId]/route'
import { GET as billingRoute } from '@/app/api/admin/billing/route'
import { getDashboardStats } from '@/lib/admin-stats'

after(() => client.end())

test('one price list: rupees in India, US dollars elsewhere, and the saving is worked out, not typed', () => {
  assert.deepEqual(decidePricing({ planType: 'premium', billingCountry: 'IN' }), {
    amountMinor: 29_900,
    currency: 'INR',
    tier: 'india',
    reason: 'India prices, in rupees, because you are connecting from India.',
  })
  const abroad = decidePricing({ planType: 'premium-yearly', billingCountry: 'US' })
  assert.deepEqual([abroad.amountMinor, abroad.currency, abroad.tier], [4_900, 'USD', 'international'])
  // A tier saved on the account wins over the connection.
  assert.equal(decidePricing({ planType: 'premium', billingCountry: 'US', lockedTier: 'india' }).currency, 'INR')

  // 12 × ₹299 = ₹3,588, so ₹2,499 is 30.35% less; 12 × $5 = $60, so $49 is 18.3% less.
  assert.equal(yearlySavingPercent('india'), 30)
  assert.equal(yearlySavingPercent('international'), 18)
  assert.equal(formatMoney(249_900, 'INR'), '₹2,499')
  assert.equal(formatMoney(4_900, 'USD'), '$49')
  assert.equal(formatMoney(12_345, 'INR'), '₹123.45')
  assert.deepEqual(
    planOffers('international').map((p) => [p.type, p.price, p.saving]),
    [
      ['premium', '$5', null],
      ['premium-yearly', '$49', 'Save 18% compared with 12 monthly passes'],
    ]
  )
})

test('the plans endpoint shows what the person would be charged', async () => {
  const get = async (headers: Record<string, string>, userId?: string) =>
    (await (await plansRoute(await request('/api/v1/subscription/plans', { headers, userId }), noContext)).json()).data

  const india = await get({ 'x-vercel-ip-country': 'IN' })
  assert.deepEqual([india.currency, india.plans[0].price, india.renews], ['INR', '₹299', false])
  const us = await get({ 'x-vercel-ip-country': 'US' })
  assert.deepEqual([us.currency, us.plans[1].price], ['USD', '$49'])

  // Someone who first paid in India keeps rupee prices abroad.
  const { id } = await createUser({ pricingTier: 'india' })
  const travelling = await get({ 'x-vercel-ip-country': 'US' }, id)
  assert.deepEqual([travelling.currency, travelling.tier], ['INR', 'india'])
})

const DAY = 86_400_000
async function passHolder(endsInMs: number, source = 'razorpay_webhook') {
  const user = await createUser()
  const now = new Date()
  await db.insert(entitlements).values({ userId: user.id, feature: 'premium', source, startsAt: new Date(now.getTime() - DAY), endsAt: new Date(now.getTime() + endsInMs), metadata: { planType: 'premium' } })
  return user.id
}

test('a pass never claims to renew, and cancel changes nothing but says why', async () => {
  const userId = await passHolder(10 * DAY)
  const status = (await (await statusRoute(await request('/api/v1/subscription/status', { userId }), noContext)).json()).data
  assert.deepEqual([status.isPremium, status.willRenew, status.cancelAtPeriodEnd], [true, false, false])
  assert.match(status.message, /^Premium until .* It does not renew\.$/)

  for (const route of [cancelRoute, oldCancelRoute]) {
    const res = await route(await request('/api/v1/subscription/cancel', { userId, method: 'POST' }), noContext)
    const body = await res.json()
    assert.equal(res.status, 200)
    assert.match(body.message, /do not renew, so there is nothing to cancel/)
    assert.equal(body.data.renews, false)
  }
  // Nothing was written, and access is unchanged.
  assert.equal((await db.select().from(subscriptionHistory).where(eq(subscriptionHistory.userId, userId))).length, 0)
  const after = (await (await statusRoute(await request('/api/v1/subscription/status', { userId }), noContext)).json()).data
  assert.equal(after.isPremium, true)
})

test('pass reminders: one at 7 days, one on the last day, never twice, and not when turned off', async () => {
  const cron = async () => (await reminderCron(await request('/api/cron/subscription-expiry', { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }), noContext)).json()
  const kinds = async (userId: string) => (await db.select().from(billingReminders).where(eq(billingReminders.userId, userId))).map((r) => r.kind)

  const weekLeft = await passHolder(5 * DAY)
  const lastDay = await passHolder(12 * 60 * 60 * 1000)
  const farOff = await passHolder(20 * DAY)
  const optedOut = await passHolder(3 * DAY)
  await db.insert(notificationPreferences).values({ userId: optedOut, renewalReminders: false })
  const granted = await passHolder(2 * DAY, 'admin_grant')

  assert.equal((await reminderCron(await request('/api/cron/subscription-expiry'), noContext)).status, 401)
  await cron()
  assert.deepEqual(await kinds(weekLeft), ['7d'])
  assert.deepEqual(await kinds(lastDay), ['1d'])
  assert.deepEqual(await kinds(farOff), [])
  assert.deepEqual(await kinds(optedOut), [])
  assert.deepEqual(await kinds(granted), [])

  // A second run the same day sends nothing new.
  await cron()
  assert.deepEqual(await kinds(weekLeft), ['7d'])

  // On the last day the second reminder goes out, once.
  await db.update(entitlements).set({ endsAt: new Date(Date.now() + 6 * 60 * 60 * 1000) }).where(and(eq(entitlements.userId, weekLeft), eq(entitlements.feature, 'premium')))
  await cron()
  await cron()
  assert.equal((await kinds(weekLeft)).filter((k) => k === '1d').length, 1)
})

// ---- Refunds, disputes and failed payments (PAY-06), receipts (PAY-10) ----------------------

const offline = {
  fetchPayment: async () => { throw new Error('offline') },
  fetchOrder: async () => { throw new Error('offline') },
  fetchOrderPayments: async () => { throw new Error('offline') },
  refundPayment: async () => { throw new Error('offline') },
}

async function buy(userId: string, planType: 'premium' | 'premium-yearly' = 'premium') {
  const orderId = `order_${randomUUID()}`
  const amount = planType === 'premium' ? 29_900 : 249_900
  await recordPaymentOrder({ userId, razorpayOrderId: orderId, planType, amountMinor: amount, currency: 'INR' })
  const razorpayPaymentId = `pay_${randomUUID()}`
  const result = await activatePayment({ id: razorpayPaymentId, order_id: orderId, status: 'captured', amount, currency: 'INR', method: 'upi' }, offline)
  assert.equal(result.outcome, 'applied')
  const [row] = await db.select().from(payments).where(eq(payments.razorpayPaymentId, razorpayPaymentId))
  return { orderId, razorpayPaymentId, row }
}
const send = async (event: string, entity: 'refund' | 'dispute' | 'payment', body: Record<string, unknown>) => {
  const res = await webhook(webhookRequest({ event, payload: { [entity]: { entity: body } } }), noContext)
  assert.equal(res.status, 200)
}
const paymentRow = async (id: string) => (await db.select().from(payments).where(eq(payments.razorpayPaymentId, id)))[0]
const premiumEnd = async (userId: string) =>
  (await db.select().from(entitlements).where(and(eq(entitlements.userId, userId), eq(entitlements.feature, 'premium'))))[0]?.endsAt ?? null
const daysFromNow = (d: Date | null) => (d ? Math.round((d.getTime() - Date.now()) / DAY) || 0 : null)

test('a full refund takes back the time it bought, once, however often Razorpay repeats it', async () => {
  const { id: userId } = await createUser()
  await buy(userId)
  const second = await buy(userId) // two months stacked
  assert.ok(daysFromNow(await premiumEnd(userId))! >= 58)

  const refund = { id: `rfnd_${randomUUID()}`, payment_id: second.razorpayPaymentId, amount: 29_900, currency: 'INR' }
  await send('refund.created', 'refund', refund)
  assert.equal((await paymentRow(second.razorpayPaymentId)).refundedMinor, 0) // not counted until processed
  await send('refund.processed', 'refund', refund)
  await send('refund.processed', 'refund', refund)

  const row = await paymentRow(second.razorpayPaymentId)
  assert.deepEqual([row.status, row.refundedMinor], ['refunded', 29_900])
  // One month taken back: the first month remains.
  const left = daysFromNow(await premiumEnd(userId))!
  assert.ok(left >= 27 && left <= 31, `expected about a month left, got ${left} days`)
  const history = await db.select().from(subscriptionHistory).where(and(eq(subscriptionHistory.userId, userId), eq(subscriptionHistory.action, 'refunded')))
  assert.equal(history.length, 1)

  // Refunding the only remaining payment ends Premium now.
  const first = (await db.select().from(payments).where(and(eq(payments.userId, userId), eq(payments.status, 'succeeded'))))[0]
  await send('refund.processed', 'refund', { id: `rfnd_${randomUUID()}`, payment_id: first.razorpayPaymentId, amount: 29_900, currency: 'INR' })
  assert.equal(daysFromNow(await premiumEnd(userId)), 0)
  assert.equal((await db.select().from(users).where(eq(users.id, userId)))[0].isPremium, false)
})

test('a partial refund keeps access; refunds that add up to the whole take it back', async () => {
  const { id: userId } = await createUser()
  const { razorpayPaymentId } = await buy(userId)
  await send('refund.processed', 'refund', { id: `rfnd_${randomUUID()}`, payment_id: razorpayPaymentId, amount: 10_000, currency: 'INR' })
  let row = await paymentRow(razorpayPaymentId)
  assert.deepEqual([row.status, row.refundedMinor], ['partially_refunded', 10_000])
  assert.ok(daysFromNow(await premiumEnd(userId))! >= 27)

  await send('refund.processed', 'refund', { id: `rfnd_${randomUUID()}`, payment_id: razorpayPaymentId, amount: 19_900, currency: 'INR' })
  row = await paymentRow(razorpayPaymentId)
  assert.deepEqual([row.status, row.refundedMinor], ['refunded', 29_900])
  assert.equal(daysFromNow(await premiumEnd(userId)), 0)
})

test('disputes: open keeps access, won restores the status, lost takes the time back', async () => {
  const { id: userId } = await createUser()
  const won = await buy(userId)
  const lost = await buy(userId)
  const disputeWon = { id: `disp_${randomUUID()}`, payment_id: won.razorpayPaymentId, amount: 29_900, currency: 'INR', reason_code: 'fraud' }
  await send('payment.dispute.created', 'dispute', disputeWon)
  assert.equal((await paymentRow(won.razorpayPaymentId)).status, 'disputed')
  await send('payment.dispute.won', 'dispute', disputeWon)
  assert.equal((await paymentRow(won.razorpayPaymentId)).status, 'succeeded')
  assert.ok(daysFromNow(await premiumEnd(userId))! >= 58)

  const disputeLost = { id: `disp_${randomUUID()}`, payment_id: lost.razorpayPaymentId, amount: 29_900, currency: 'INR' }
  await send('payment.dispute.created', 'dispute', disputeLost)
  await send('payment.dispute.lost', 'dispute', disputeLost)
  await send('payment.dispute.lost', 'dispute', disputeLost)
  assert.equal((await paymentRow(lost.razorpayPaymentId)).status, 'dispute_lost')
  const left = daysFromNow(await premiumEnd(userId))!
  assert.ok(left >= 27 && left <= 31, `expected about a month left, got ${left} days`)
  const rows = await db.select().from(paymentAdjustments).where(eq(paymentAdjustments.razorpayId, disputeLost.id))
  assert.deepEqual(rows.map((r) => r.status), ['lost'])
})

test('a failed payment is recorded for support and grants nothing', async () => {
  const { id: userId } = await createUser()
  const orderId = `order_${randomUUID()}`
  await recordPaymentOrder({ userId, razorpayOrderId: orderId, planType: 'premium', amountMinor: 29_900, currency: 'INR' })
  const id = `pay_${randomUUID()}`
  await send('payment.failed', 'payment', { id, order_id: orderId, status: 'failed', amount: 29_900, currency: 'INR', error_description: 'Card declined' })
  const row = await paymentRow(id)
  assert.deepEqual([row.status, row.userId, (row.metadata as any).error], ['failed', userId, 'Card declined'])
  assert.equal(await premiumEnd(userId), null)
})

test('support can start a refund from admin; it counts when Razorpay confirms it', async () => {
  const { id: userId } = await createUser()
  const { row, razorpayPaymentId } = await buy(userId)
  const calls: any[] = []
  const gateway = { ...offline, refundPayment: async (id: string, input: any) => { calls.push([id, input.amount]); return { id: `rfnd_${randomUUID()}`, amount: input.amount, currency: 'INR' } } }

  assert.deepEqual(await startRefund({ paymentId: row.id, amountMinor: 40_000, reason: 'too much', adminEmail: 'a@x' }, gateway), {
    ok: false, error: 'Refund must be a whole amount between 1 and 29900 (minor units)', status: 400,
  })
  const started = await startRefund({ paymentId: row.id, reason: 'Asked within 7 days', adminEmail: 'support@example.test' }, gateway)
  assert.ok(started.ok)
  assert.deepEqual(calls, [[razorpayPaymentId, 29_900]])
  // Nothing more can be refunded while that one is pending.
  assert.equal((await startRefund({ paymentId: row.id, reason: 'again', adminEmail: 'a@x' }, gateway)).ok, false)
  assert.equal((await paymentRow(razorpayPaymentId)).refundedMinor, 0)

  await send('refund.processed', 'refund', { id: (started as any).refundId, payment_id: razorpayPaymentId, amount: 29_900, currency: 'INR' })
  const [adj] = await db.select().from(paymentAdjustments).where(eq(paymentAdjustments.razorpayId, (started as any).refundId))
  assert.deepEqual([adj.status, adj.requestedBy, adj.reason], ['processed', 'support@example.test', 'Asked within 7 days'])
  assert.equal((await paymentRow(razorpayPaymentId)).status, 'refunded')

  // Only admins who manage subscriptions may call the endpoint.
  const res = await adminRefund(await request(`/api/admin/payments/${row.id}/refund`, { userId, body: { reason: 'please' } }), { params: Promise.resolve({ paymentId: row.id }) })
  assert.equal(res.status, 403)
})

test('the receipt states the exact amount and currency, any refund, and no tax', async () => {
  const { id: userId } = await createUser({ name: 'Asha Rao' })
  const { row, razorpayPaymentId } = await buy(userId, 'premium-yearly')
  await send('refund.processed', 'refund', { id: `rfnd_${randomUUID()}`, payment_id: razorpayPaymentId, amount: 50_000, currency: 'INR' })
  const res = await receipt(await request(`/api/v1/subscription/invoices/${row.id}`, { userId }), { params: Promise.resolve({ paymentId: row.id }) })
  assert.equal(res.headers.get('content-type'), 'application/pdf')
  const pdf = Buffer.from(await res.arrayBuffer()).toString('latin1')
  for (const text of ['Payment receipt', 'Asha Rao', 'Premium for a year \\(prepaid pass; does not renew\\)', 'Amount: INR 2,499.00', 'Refunded: INR 500.00', 'Paid, partly refunded']) {
    assert.ok(pdf.includes(text), `receipt should contain ${text}`)
  }
  assert.ok(!/GST|tax|\?/i.test(pdf.split('stream')[1].split('endstream')[0]), 'no tax lines and no "?" characters')

  // Someone else cannot read it.
  const { id: other } = await createUser()
  const denied = await receipt(await request(`/api/v1/subscription/invoices/${row.id}`, { userId: other }), { params: Promise.resolve({ paymentId: row.id }) })
  assert.equal(denied.status, 404)
})

// ---- Revenue (ADM-03) ------------------------------------------------------------------------

test('revenue for a period matches hand totals, per currency, on India days', async () => {
  // March 2020, chosen so no other test's payments fall inside it.
  // The test database persists between runs, so clear what earlier runs of this test left there.
  const oldFixtures = sql`${users.createdAt} < '2021-01-01'`
  const fixtureUsers = db.select({ id: users.id }).from(users).where(oldFixtures)
  const fixturePayments = db.select({ id: payments.id }).from(payments).where(inArray(payments.userId, fixtureUsers))
  await db.delete(paymentAdjustments).where(inArray(paymentAdjustments.paymentId, fixturePayments))
  await db.delete(payments).where(inArray(payments.userId, fixtureUsers))
  await db.delete(entitlements).where(inArray(entitlements.userId, fixtureUsers))
  await db.delete(users).where(oldFixtures)
  const at = (iso: string) => new Date(iso)
  const person = async (createdAt: string) => (await createUser({ createdAt: at(createdAt) })).id
  const pay = async (userId: string, amountMinor: number, currency: string, createdAt: string, status = 'succeeded') => {
    const [row] = await db
      .insert(payments)
      .values({ userId, provider: 'razorpay', razorpayPaymentId: `pay_${randomUUID()}`, amount: String(amountMinor), amountMinor, currency, status, createdAt: at(createdAt) })
      .returning()
    return row
  }
  const adjust = async (paymentId: string, kind: string, status: string, amountMinor: number, currency: string, when: string) =>
    db.insert(paymentAdjustments).values({ paymentId, kind, status, amountMinor, currency, razorpayId: `x_${randomUUID()}`, createdAt: at(when), updatedAt: at(when) })

  const a = await person('2020-03-01T06:00:00Z') // signed up in March, paid
  const b = await person('2019-06-01T06:00:00Z')
  const c = await person('2019-06-01T06:00:00Z')
  const d = await person('2020-03-03T06:00:00Z') // signed up in March, paid in dollars
  const e = await person('2020-03-04T06:00:00Z') // signed up in March, payment failed
  const f = await person('2019-06-01T06:00:00Z') // paid in February, refunded in March

  const pa = await pay(a, 29_900, 'INR', '2020-03-05T06:00:00Z', 'partially_refunded')
  await adjust(pa.id, 'refund', 'processed', 10_000, 'INR', '2020-03-10T06:00:00Z')
  await pay(b, 249_900, 'INR', '2020-03-31T17:30:00Z') // 23:00 on 31 March in India: inside
  await pay(c, 29_900, 'INR', '2020-03-31T19:00:00Z') // 00:30 on 1 April in India: outside
  const pd = await pay(d, 500, 'USD', '2020-03-15T06:00:00Z', 'dispute_lost')
  await adjust(pd.id, 'dispute', 'lost', 500, 'USD', '2020-03-20T06:00:00Z')
  await pay(e, 29_900, 'INR', '2020-03-12T06:00:00Z', 'failed')
  const pf = await pay(f, 29_900, 'INR', '2020-02-20T06:00:00Z', 'refunded')
  await adjust(pf.id, 'refund', 'processed', 29_900, 'INR', '2020-03-02T06:00:00Z')
  await adjust(pf.id, 'refund', 'pending', 5_000, 'INR', '2020-03-03T06:00:00Z') // not counted

  const { id: adminId } = await createUser({ isAdmin: true, adminRole: 'super_admin' })
  const res = await billingRoute(await request('/api/admin/billing?from=2020-03-01&to=2020-03-31', { userId: adminId }), noContext)
  assert.equal(res.status, 200)
  const { summary, payments: listed, period } = (await res.json()).data
  assert.deepEqual(period, { from: '2020-03-01', to: '2020-03-31', timeZone: 'Asia/Kolkata' })
  assert.deepEqual(summary.totals, [
    // ₹299 + ₹2,499 taken; ₹100 + ₹299 refunded (the February payment's refund counts in March).
    { currency: 'INR', payments: 2, grossMinor: 279_800, refundsMinor: 39_900, disputesLostMinor: 0, netMinor: 239_900 },
    { currency: 'USD', payments: 1, grossMinor: 500, refundsMinor: 0, disputesLostMinor: 500, netMinor: 0 },
  ])
  assert.deepEqual(
    [summary.failedPayments, summary.payingPeople, summary.firstTimeBuyers, summary.signups, summary.signupsWhoBought],
    [1, 3, 3, 3, 2]
  )
  assert.equal(listed.length, 4) // a, b, d and the failed one; not the 1 April payment
  assert.equal(listed.find((p: any) => p.status === 'failed').email.endsWith('@example.test'), true)

  // Not for people without the billing permission.
  const { id: contentAdmin } = await createUser({ isAdmin: true, adminRole: 'content_admin' })
  assert.equal((await billingRoute(await request('/api/admin/billing', { userId: contentAdmin }), noContext)).status, 403)
  assert.equal((await billingRoute(await request('/api/admin/billing?from=2020-04-01&to=2020-03-01', { userId: adminId }), noContext)).status, 400)
})

test('the dashboard counts paid passes apart from free grants', async () => {
  // A moment in 2020 so passes from other tests (which start now) are not active then.
  const now = new Date('2020-06-15T06:00:00Z')
  await db.delete(entitlements).where(sql`${entitlements.endsAt} < '2021-01-01'`) // left by earlier runs
  const pass = async (source: string) => {
    const { id } = await createUser()
    await db.insert(entitlements).values({ userId: id, feature: 'premium', source, startsAt: new Date('2020-06-01T00:00:00Z'), endsAt: new Date('2020-07-01T00:00:00Z'), metadata: { planType: 'premium' } })
  }
  await pass('razorpay_webhook')
  await pass('razorpay_webhook')
  await pass('admin_grant')
  const stats = await getDashboardStats(now)
  assert.equal(stats.premiumUsers, 2)
  assert.equal(stats.grantedPremiumUsers, 1)
})
