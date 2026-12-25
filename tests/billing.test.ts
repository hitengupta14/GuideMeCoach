// Stage 7 billing: one price list (PAY-08), passes (PAY-07), refunds and disputes (PAY-06),
// receipts (PAY-10) and the admin revenue view (ADM-03).
import { createUser, noContext, request } from './helpers'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { client } from '@/db'
import { decidePricing } from '@/lib/pricing'
import { formatMoney, planOffers, yearlySavingPercent } from '@/lib/plans'
import { GET as plansRoute } from '@/app/api/v1/subscription/plans/route'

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
