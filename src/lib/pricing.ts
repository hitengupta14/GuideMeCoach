import { planPrice, type Currency, type PlanType, type PricingTier } from '@/lib/plans'

export type { PlanType, PricingTier } from '@/lib/plans'

export interface PricingDecision {
  /** Integer minor units: paise for INR, cents for USD. */
  amountMinor: number
  currency: Currency
  tier: PricingTier
  reason: string
}

function inferTierFromCountry(countryCode?: string | null): PricingTier {
  if (!countryCode) return 'international'
  return countryCode.trim().toUpperCase() === 'IN' ? 'india' : 'international'
}

/**
 * Which price a person pays. A tier saved on the account (set at the first purchase) wins, so a
 * person who paid in rupees keeps rupee prices when travelling (PAY-08). Otherwise the country of
 * the connection decides.
 */
export function decidePricing(options: {
  planType: PlanType
  billingCountry?: string | null
  lockedTier?: PricingTier | null
}): PricingDecision {
  const locked = options.lockedTier ?? null
  const tier = locked ?? inferTierFromCountry(options.billingCountry)
  const { amount, currency } = planPrice(options.planType, tier)
  const reason = locked
    ? `${tier === 'india' ? 'India' : 'International'} prices, saved on your account at your first purchase.`
    : tier === 'india'
      ? 'India prices, in rupees, because you are connecting from India.'
      : 'International prices, in US dollars, because you are connecting from outside India.'
  return { amountMinor: amount, currency, tier, reason }
}
