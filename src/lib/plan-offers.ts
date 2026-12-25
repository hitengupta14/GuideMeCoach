import 'server-only'

import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { users } from '@/db/schema'
import { decidePricing } from '@/lib/pricing'
import { isPricingTier, planOffers, REFUND_POLICY } from '@/lib/plans'

/**
 * The passes this person would be charged for, in the currency they would pay (PAY-08): the body of
 * GET /api/v1/subscription/plans, and what the pricing page renders with. A signed-in person gets
 * the tier saved on their account; anyone else gets the tier for their connection's country.
 */
export async function plansFor(userId: string | null, billingCountry: string | null) {
  let lockedTier = null
  if (userId) {
    const [user] = await db.select({ pricingTier: users.pricingTier }).from(users).where(eq(users.id, userId)).limit(1)
    lockedTier = isPricingTier(user?.pricingTier) ? user.pricingTier : null
  }
  const decision = decidePricing({ planType: 'premium', billingCountry, lockedTier })
  return {
    tier: decision.tier,
    currency: decision.currency,
    reason: decision.reason,
    renews: false as const,
    refundPolicy: REFUND_POLICY,
    plans: planOffers(decision.tier),
  }
}
