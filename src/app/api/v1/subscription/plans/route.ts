import { NextRequest, NextResponse } from 'next/server'
import { verifySession } from '@/lib/auth-helpers'
import { detectCountryFromRequest } from '@/lib/request-country'
import { plansFor } from '@/lib/plan-offers'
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
    return NextResponse.json(
      { success: true, data: await plansFor(userId, detectCountryFromRequest(req)) },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  },
  { name: 'v1.subscription.plans' }
)
