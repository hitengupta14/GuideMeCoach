/**
 * The one list of Premium prices (PAY-08). The pricing page, checkout, the server that creates
 * Razorpay orders, receipts and the phone app (through GET /api/v1/subscription/plans) all read it,
 * so the price shown is the price charged.
 *
 * Amounts are integers in the currency's minor unit: paise for INR, cents for USD.
 * People in India pay in rupees; everyone else pays in US dollars (owner's decision, Stage 7).
 * Premium is a prepaid pass: one payment, no automatic renewal.
 *
 * Safe to import in the browser: no server code here.
 */

export type PricingTier = 'india' | 'international'
export type PlanType = 'premium' | 'premium-yearly'
export type Currency = 'INR' | 'USD'

export const PLAN_TYPES: PlanType[] = ['premium', 'premium-yearly']

export const TIER_CURRENCY: Record<PricingTier, Currency> = { india: 'INR', international: 'USD' }

export const PLAN_PRICES: Record<PricingTier, Record<PlanType, number>> = {
  india: { premium: 29_900, 'premium-yearly': 249_900 },
  international: { premium: 500, 'premium-yearly': 4_900 },
}

/**
 * Prices charged before Stage 7, kept only so an old order can still be recognised when its
 * local record is missing. International orders were charged in rupees then.
 */
export const LEGACY_PRICES: Array<{ planType: PlanType; amount: number; currency: Currency; tier: PricingTier }> = [
  { planType: 'premium', amount: 41_500, currency: 'INR', tier: 'international' },
  { planType: 'premium-yearly', amount: 406_700, currency: 'INR', tier: 'international' },
]

export const PLAN_DETAILS: Record<PlanType, { name: string; shortName: string; months: number; period: string }> = {
  premium: { name: 'Premium for a month', shortName: 'a month', months: 1, period: 'month' },
  'premium-yearly': { name: 'Premium for a year', shortName: 'a year', months: 12, period: 'year' },
}

/** Refunds the business offers; one wording everywhere. */
export const REFUND_POLICY = 'Ask within 7 days of paying and we will refund you in full.'

export function isPlanType(value: unknown): value is PlanType {
  return value === 'premium' || value === 'premium-yearly'
}

export function isPricingTier(value: unknown): value is PricingTier {
  return value === 'india' || value === 'international'
}

export function planPrice(planType: PlanType, tier: PricingTier): { amount: number; currency: Currency } {
  return { amount: PLAN_PRICES[tier][planType], currency: TIER_CURRENCY[tier] }
}

/** "₹2,499" or "$49"; shows paise or cents only when there are some. */
export function formatMoney(amountMinor: number, currency: string): string {
  const major = amountMinor / 100
  const whole = Number.isInteger(major)
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(major)
  } catch {
    return `${currency} ${major.toFixed(2)}`
  }
}

/** Whole percent saved by the yearly pass against 12 monthly passes, rounded down. */
export function yearlySavingPercent(tier: PricingTier): number {
  const monthly = PLAN_PRICES[tier].premium * 12
  return Math.floor(((monthly - PLAN_PRICES[tier]['premium-yearly']) / monthly) * 100)
}

export interface PlanOffer {
  type: PlanType
  name: string
  amount: number
  currency: Currency
  price: string
  months: number
  period: string
  /** Only on the yearly pass. */
  saving: string | null
}

export function planOffers(tier: PricingTier): PlanOffer[] {
  return PLAN_TYPES.map((type) => {
    const { amount, currency } = planPrice(type, tier)
    const detail = PLAN_DETAILS[type]
    return {
      type,
      name: detail.name,
      amount,
      currency,
      price: formatMoney(amount, currency),
      months: detail.months,
      period: detail.period,
      saving: type === 'premium-yearly' ? `Save ${yearlySavingPercent(tier)}% compared with 12 monthly passes` : null,
    }
  })
}
