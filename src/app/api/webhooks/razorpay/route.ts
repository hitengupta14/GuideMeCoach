import { createHash } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { paymentWebhookEvents } from '@/db/schema-mobile'
import { eq, sql } from 'drizzle-orm'
import { verifyWebhookSignature } from '@/lib/razorpay'
import { logger } from '@/lib/logger'
import { withApiTelemetry } from '@/lib/api-telemetry'
import { activatePayment, razorpayGateway, type RazorpayPayment } from '@/lib/payments'
import { applyDisputeEvent, applyRefundEvent, isDisputeEvent, recordFailedPayment } from '@/lib/payment-adjustments'

/**
 * Razorpay Webhook Handler
 * Grants access for captured payments only; see `src/lib/payments.ts`. Premium is sold as
 * prepaid passes, so there are no Razorpay Subscriptions events to handle (PAY-07).
 * 
 * Configure webhook URL in Razorpay Dashboard:
 * URL: https://yourdomain.com/api/webhooks/razorpay
 * Events: payment.captured, order.paid, payment.authorized, payment.failed,
 *         refund.created, refund.processed, refund.failed, payment.dispute.* (PAY-06)
 */
export const dynamic = 'force-dynamic'

type Outcome = { status: 'processed' | 'ignored' | 'rejected'; reason?: string }

export const POST = withApiTelemetry(
  async (req: NextRequest) => {
    const body = await req.text()
    const signature = req.headers.get('x-razorpay-signature')

    if (!signature) {
      return NextResponse.json(
        { success: false, error: 'Missing signature' },
        { status: 400 }
      )
    }

    if (!verifyWebhookSignature(body, signature)) {
      logger.warn('Invalid Razorpay webhook signature')
      return NextResponse.json(
        { success: false, error: 'Invalid signature' },
        { status: 400 }
      )
    }

    const event = JSON.parse(body)
    const eventType = String(event.event)
    const payment = event.payload?.payment?.entity as RazorpayPayment | undefined
    const relatedPaymentId: string | undefined =
      payment?.id ?? event.payload?.refund?.entity?.payment_id ?? event.payload?.dispute?.entity?.payment_id
    // Razorpay repeats the same id when it retries a delivery.
    const eventId =
      req.headers.get('x-razorpay-event-id') || createHash('sha256').update(body).digest('hex')

    // Save the event first, so a failure below leaves a record that can be replayed.
    const [record] = await db
      .insert(paymentWebhookEvents)
      .values({
        eventId,
        eventType,
        attempts: 1,
        razorpayOrderId: payment?.order_id,
        razorpayPaymentId: relatedPaymentId,
      })
      .onConflictDoUpdate({
        target: paymentWebhookEvents.eventId,
        set: { attempts: sql`${paymentWebhookEvents.attempts} + 1` },
      })
      .returning()

    if (record.status === 'processed' || record.status === 'ignored') {
      return NextResponse.json({ success: true, received: true, duplicate: true })
    }

    logger.info('Razorpay webhook received', { eventType, eventId })

    try {
      const outcome = await handleEvent(eventType, event.payload, payment)
      await saveOutcome(record.id, outcome.status, outcome.reason)
      if (outcome.status === 'rejected') {
        // A retry cannot fix this, so accept the delivery and alert a person instead.
        logger.error('Razorpay webhook needs attention', new Error(outcome.reason), {
          eventId,
          eventType,
          razorpayPaymentId: payment?.id,
        })
      }
      return NextResponse.json({ success: true, received: true })
    } catch (error) {
      logger.error('Razorpay webhook failed; Razorpay will retry', error, {
        eventId,
        eventType,
        razorpayPaymentId: payment?.id,
      })
      await saveOutcome(record.id, 'failed', String((error as Error)?.message ?? error)).catch(
        () => {}
      )
      return NextResponse.json({ success: false, error: 'Processing failed' }, { status: 500 })
    }
  },
  { name: 'webhooks.razorpay', includeUserId: false }
)

async function saveOutcome(id: string, status: Outcome['status'] | 'failed', reason?: string) {
  await db
    .update(paymentWebhookEvents)
    .set({ status, reason: reason?.slice(0, 500) ?? null, processedAt: new Date() })
    .where(eq(paymentWebhookEvents.id, id))
}

async function handleEvent(
  eventType: string,
  payload: any,
  payment: RazorpayPayment | undefined
): Promise<Outcome> {
  switch (eventType) {
    case 'payment.authorized': {
      // Authorized money is only reserved. Ask Razorpay whether it has been captured since.
      if (!payment?.id) return { status: 'rejected', reason: 'Event has no payment' }
      return applyPayment(await razorpayGateway.fetchPayment(payment.id))
    }

    case 'payment.captured':
    case 'order.paid':
      if (!payment) return { status: 'rejected', reason: 'Event has no payment' }
      return applyPayment(payment)

    case 'payment.failed':
      if (!payment) return { status: 'rejected', reason: 'Event has no payment' }
      return recordFailedPayment(payment)

    case 'refund.created':
    case 'refund.processed':
    case 'refund.failed':
      return applyRefundEvent(eventType, payload?.refund?.entity ?? {})

    default:
      if (isDisputeEvent(eventType)) return applyDisputeEvent(eventType, payload?.dispute?.entity ?? {})
      return { status: 'ignored', reason: 'Event type is not used' }
  }
}

async function applyPayment(payment: RazorpayPayment): Promise<Outcome> {
  const result = await activatePayment(payment)
  if (result.outcome === 'rejected') return { status: 'rejected', reason: result.reason }
  if (result.outcome === 'not_captured') {
    return { status: 'ignored', reason: 'Payment is not captured yet' }
  }
  return { status: 'processed' }
}
