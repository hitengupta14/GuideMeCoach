// Stage 7 billing: one price list (PAY-08), passes (PAY-07), refunds and disputes (PAY-06),
// receipts (PAY-10) and the admin revenue view (ADM-03).
import { createUser, noContext, request } from './helpers'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { and, eq } from 'drizzle-orm'
import { client, db } from '@/db'
import { entitlements, notificationPreferences, subscriptionHistory } from '@/db/schema'
import { billingReminders } from '@/db/schema-mobile'
import { decidePricing } from '@/lib/pricing'
import { formatMoney, planOffers, yearlySavingPercent } from '@/lib/plans'
import { GET as plansRoute } from '@/app/api/v1/subscription/plans/route'
import { POST as cancelRoute } from '@/app/api/v1/subscription/cancel/route'
import { POST as oldCancelRoute } from '@/app/api/user/subscription/cancel/route'
import { GET as statusRoute } from '@/app/api/v1/subscription/status/route'
import { GET as reminderCron } from '@/app/api/cron/subscription-expiry/route'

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
