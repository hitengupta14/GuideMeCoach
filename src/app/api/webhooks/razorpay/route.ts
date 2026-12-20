import { createHash } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { entitlements, users } from '@/db/schema'
import { paymentWebhookEvents } from '@/db/schema-mobile'
import { eq, sql } from 'drizzle-orm'
import { verifyWebhookSignature } from '@/lib/razorpay'
import { logger } from '@/lib/logger'
import { withApiTelemetry } from '@/lib/api-telemetry'
import { isEntitlementsAvailable } from '@/lib/entitlements'
import { activatePayment, razorpayGateway, type RazorpayPayment } from '@/lib/payments'

/**
 * Razorpay Webhook Handler
 * Grants access for captured payments only; see `src/lib/payments.ts`.
 * 
 * Configure webhook URL in Razorpay Dashboard:
 * URL: https://yourdomain.com/api/webhooks/razorpay
 * Events: payment.captured, order.paid, payment.authorized, payment.failed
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
        razorpayPaymentId: payment?.id,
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
    case 'subscription.charged':
      if (!payment) return { status: 'rejected', reason: 'Event has no payment' }
      return applyPayment(payment)

    case 'payment.failed':
      return {
        status: 'ignored',
        reason: payload?.payment?.entity?.error_description || 'Payment failed',
      }

    case 'subscription.activated':
      await handleSubscriptionActivated(payload.subscription.entity)
      return { status: 'processed' }

    case 'subscription.cancelled':
    case 'subscription.completed':
      await handleSubscriptionCancelled(payload.subscription.entity)
      return { status: 'processed' }

    default:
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

async function handleSubscriptionActivated(subscription: any) {
  const userId = subscription?.notes?.userId

  if (!userId) {
    logger.warn('Razorpay subscription missing userId; skipping', {
      razorpaySubscriptionId: subscription?.id,
    })
    return
  }

  const now = new Date()
  const endsAtSeconds = Number(subscription?.end_at || 0)
  const endsAt = endsAtSeconds ? new Date(endsAtSeconds * 1000) : null

  if (!endsAt) {
    logger.warn('Razorpay subscription missing end_at; skipping', {
      userId,
      razorpaySubscriptionId: subscription?.id,
    })
    return
  }

  const [existingUser] = await db
    .select({ subscriptionEndsAt: users.subscriptionEndsAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)

  if (!existingUser) {
    logger.warn('Razorpay subscription user not found; skipping', { userId })
    return
  }

  const nextEndsAt =
    existingUser.subscriptionEndsAt && existingUser.subscriptionEndsAt.getTime() > endsAt.getTime()
      ? existingUser.subscriptionEndsAt
      : endsAt

  const entitlementsAvailable = await isEntitlementsAvailable()
  if (entitlementsAvailable) {
    await db
      .insert(entitlements)
      .values({
        userId,
        feature: 'premium',
        source: 'razorpay_webhook',
        startsAt: now,
        endsAt: nextEndsAt,
        metadata: {
          planType: subscription?.notes?.planType === 'premium-yearly' ? 'premium-yearly' : 'premium',
          provider: 'razorpay',
          razorpaySubscriptionId: subscription?.id,
        },
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [entitlements.userId, entitlements.feature],
        set: {
          source: 'razorpay_webhook',
          startsAt: now,
          endsAt: sql`CASE
            WHEN ${entitlements.endsAt} IS NULL THEN NULL
            WHEN ${entitlements.endsAt} < ${nextEndsAt} THEN ${nextEndsAt}
            ELSE ${entitlements.endsAt}
          END`,
          metadata: {
            planType: subscription?.notes?.planType === 'premium-yearly' ? 'premium-yearly' : 'premium',
            provider: 'razorpay',
            razorpaySubscriptionId: subscription?.id,
          },
          updatedAt: sql`now()`,
        },
      })
  }

  await db
    .update(users)
    .set({
      isPremium: true,
      subscriptionEndsAt: nextEndsAt,
      updatedAt: now,
    })
    .where(eq(users.id, userId))

  logger.info('Razorpay subscription activated', {
    userId,
    razorpaySubscriptionId: subscription?.id,
  })
}

async function handleSubscriptionCancelled(subscription: any) {
  const userId = subscription?.notes?.userId

  if (!userId) {
    logger.warn('Razorpay subscription cancellation missing userId; skipping', {
      razorpaySubscriptionId: subscription?.id,
    })
    return
  }

  // When cancelled, keep premium until subscription ends naturally.
  // Don't immediately revoke access - let subscriptionEndsAt handle it.
  const now = new Date()

  await db
    .update(users)
    .set({
      pendingPlanType: null,
      pendingPlanStartsAt: null,
      updatedAt: now,
    })
    .where(eq(users.id, userId))

  logger.info('Razorpay subscription cancelled', {
    userId,
    razorpaySubscriptionId: subscription?.id,
  })
}
