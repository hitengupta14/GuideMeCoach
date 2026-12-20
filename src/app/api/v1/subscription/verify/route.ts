import { NextRequest, NextResponse } from 'next/server'
import { verifySession } from '@/lib/auth-helpers'
import { verifyRazorpaySignature } from '@/lib/razorpay'
import { activatePayment, razorpayGateway } from '@/lib/payments'
import { db } from '@/db'
import { paymentOrders } from '@/db/schema-mobile'
import { eq } from 'drizzle-orm'
import { logger } from '@/lib/logger'
import { withApiTelemetry } from '@/lib/api-telemetry'

/**
 * Confirm a payment after checkout and activate it if Razorpay reports it as captured
 * Called after successful payment on frontend
 */
async function verifyPayment(req: NextRequest) {
  try {
    const userId = await verifySession(req)
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = await req.json()

    // Validate required fields
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return NextResponse.json(
        { success: false, error: 'Missing payment verification parameters' },
        { status: 400 }
      )
    }

    // Verify signature
    const isValid = verifyRazorpaySignature(
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    )

    if (!isValid) {
      return NextResponse.json(
        { success: false, error: 'Invalid payment signature' },
        { status: 400 }
      )
    }

    const [order] = await db
      .select({ userId: paymentOrders.userId, planType: paymentOrders.planType })
      .from(paymentOrders)
      .where(eq(paymentOrders.razorpayOrderId, razorpay_order_id))
      .limit(1)
    if (order && order.userId !== userId) {
      return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 })
    }

    // The browser only tells us which payment to look at. Amount, plan and capture status
    // come from Razorpay and our own order record, so nothing sent here can grant access.
    let activated = false
    try {
      const payment = await razorpayGateway.fetchPayment(razorpay_payment_id)
      if (payment.order_id === razorpay_order_id) {
        const result = await activatePayment(payment)
        activated = result.outcome === 'applied' || result.outcome === 'already_applied'
        if (result.outcome === 'rejected') {
          logger.error('Verified payment could not be activated', new Error(result.reason), {
            userId,
            orderId: razorpay_order_id,
          })
        }
      }
    } catch (error) {
      // The webhook or the reconciliation job will finish the job.
      logger.warn('Payment could not be activated during verification', {
        userId,
        orderId: razorpay_order_id,
        error: error instanceof Error ? error.message : String(error),
      })
    }

    return NextResponse.json(
      {
        success: true,
        message: activated
          ? 'Payment confirmed. Premium is active.'
          : 'Payment received. We are confirming it with the bank; Premium will turn on shortly.',
        data: {
          paymentId: razorpay_payment_id,
          orderId: razorpay_order_id,
          planType: order?.planType,
          activated,
        },
      },
      { status: activated ? 200 : 202 }
    )
  } catch (error: any) {
    logger.error('Payment verification error', error)
    
    return NextResponse.json(
      { 
        success: false, 
        error: 'Failed to verify payment',
      },
      { status: 500 }
    )
  }
}

export const POST = withApiTelemetry(verifyPayment, { name: 'v1.subscription.verify' })
