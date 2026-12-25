import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { users } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { createRazorpayOrderWithPricing } from '@/lib/razorpay'
import { decidePricing } from '@/lib/pricing'
import { isPlanType, isPricingTier, PLAN_DETAILS, formatMoney } from '@/lib/plans'
import { detectCountryFromRequest } from '@/lib/request-country'
import { verifySession } from '@/lib/auth-helpers'
import { withApiTelemetry } from '@/lib/api-telemetry'
import { logger } from '@/lib/logger'
import { recordPaymentOrder } from '@/lib/payments'

/**
 * Create a Razorpay order for a prepaid pass.
 * 1. The server decides the price (`decidePricing`, from `src/lib/plans.ts`).
 * 2. The browser or phone opens Razorpay checkout for that exact amount and currency.
 * 3. The webhook, the verify call or the reconciliation job grants access after capture.
 */
export const POST = withApiTelemetry(
  async (req: NextRequest) => {
    let userId: string | null = null
    try {
      userId = await verifySession(req)
      if (!userId) {
        return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
      }

      const body = await req.json().catch(() => ({}))
      const planType = body?.planType
      if (!isPlanType(planType)) {
        return NextResponse.json(
          { success: false, error: 'Invalid plan type. Use "premium" or "premium-yearly"' },
          { status: 400 }
        )
      }

      const [user] = await db
        .select({ id: users.id, name: users.name, email: users.email, pricingTier: users.pricingTier })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1)
      if (!user) {
        return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
      }

      const decision = decidePricing({
        planType,
        billingCountry: detectCountryFromRequest(req),
        lockedTier: isPricingTier(user.pricingTier) ? user.pricingTier : null,
      })
      logger.info('Razorpay pricing decision', {
        userId,
        tier: decision.tier,
        amountMinor: decision.amountMinor,
        currency: decision.currency,
      })

      let order
      try {
        order = await createRazorpayOrderWithPricing(decision.amountMinor, decision.currency, planType, userId, {
          tier: decision.tier,
        })
      } catch (error: any) {
        // Razorpay refuses currencies the account has not switched on. Say so plainly instead of
        // quietly charging another currency.
        if (decision.currency !== 'INR' && Number(error?.statusCode) === 400) {
          logger.error('Razorpay refused a non-rupee order; is international payments enabled?', error, {
            userId,
            currency: decision.currency,
          })
          return NextResponse.json(
            {
              success: false,
              error: `Payments in ${decision.currency} are not available yet. Email support@guidemecoach.com and we will help.`,
              code: 'CURRENCY_UNAVAILABLE',
            },
            { status: 503 }
          )
        }
        throw error
      }

      // Must be saved before checkout opens: activation checks the payment against this record.
      await recordPaymentOrder({
        userId,
        razorpayOrderId: order.orderId,
        planType,
        amountMinor: decision.amountMinor,
        currency: decision.currency,
        metadata: { tier: decision.tier, pricingReason: decision.reason },
      })

      const detail = PLAN_DETAILS[planType]
      return NextResponse.json({
        success: true,
        data: {
          orderId: order.orderId,
          amount: decision.amountMinor,
          currency: decision.currency,
          keyId: order.keyId,
          plan: {
            type: planType,
            name: detail.name,
            amount: decision.amountMinor,
            currency: decision.currency,
            price: formatMoney(decision.amountMinor, decision.currency),
            period: detail.period,
            renews: false,
          },
          pricing: { tier: decision.tier, reason: decision.reason },
          userDetails: { name: user.name || '', email: user.email },
        },
      })
    } catch (error: any) {
      logger.error('Razorpay order creation error', error as Error, { userId: userId ?? undefined })
      if (error?.message?.includes?.('Razorpay credentials')) {
        return NextResponse.json(
          { success: false, error: 'Payments are not set up yet. Email support@guidemecoach.com.' },
          { status: 503 }
        )
      }
      return NextResponse.json({ success: false, error: 'Failed to create payment order' }, { status: 500 })
    }
  },
  { name: 'v1.subscription.create' }
)
