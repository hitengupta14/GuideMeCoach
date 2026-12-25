import { NextRequest, NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { users } from '@/db/schema'
import { verifySession } from '@/lib/auth-helpers'
import { decidePricing } from '@/lib/pricing'
import { detectCountryFromRequest } from '@/lib/request-country'
import { isPricingTier, planOffers, REFUND_POLICY } from '@/lib/plans'
import { withApiTelemetry } from '@/lib/api-telemetry'

export const dynamic = 'force-dynamic'

/**
 * GET /api/v1/subscription/plans
 * The passes this person would be charged for, in the currency they would pay (PAY-08). The web
 * pricing and checkout pages and the phone app show exactly this. Signing in is optional; a
 * signed-in person gets the tier saved on their account.
 */
export const GET = withApiTelemetry(
  async (req: NextRequest) => {
    const userId = await verifySession(req).catch(() => null)
    let lockedTier = null
    if (userId) {
      const [user] = await db.select({ pricingTier: users.pricingTier }).from(users).where(eq(users.id, userId)).limit(1)
      lockedTier = isPricingTier(user?.pricingTier) ? user.pricingTier : null
    }
    const decision = decidePricing({ planType: 'premium', billingCountry: detectCountryFromRequest(req), lockedTier })
    return NextResponse.json(
      {
        success: true,
        data: {
          tier: decision.tier,
          currency: decision.currency,
          reason: decision.reason,
          renews: false,
          refundPolicy: REFUND_POLICY,
          plans: planOffers(decision.tier),
        },
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  },
  { name: 'v1.subscription.plans' }
)
