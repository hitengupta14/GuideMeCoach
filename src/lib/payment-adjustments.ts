import 'server-only'

import { and, eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import { entitlements, subscriptionHistory, users } from '@/db/schema'
import { paymentAdjustments, paymentOrders, payments } from '@/db/schema-mobile'
import { logger } from '@/lib/logger'
import { razorpayGateway, type PaymentGateway, type RazorpayPayment } from '@/lib/payments'

/**
 * What happens to a payment after it succeeds (PAY-06): failed attempts, refunds and disputes.
 *
 * - A failed attempt is saved so support can see it. Access is not touched.
 * - A refund counts once Razorpay says it was processed. A full refund takes back the time that
 *   payment bought; a partial refund keeps access (support decided to give part of it back).
 * - A dispute is recorded when opened. If it is lost, the money is gone, so the time that
 *   payment bought is taken back. Won or closed disputes change nothing.
 *
 * Each Razorpay refund or dispute id is one row in payment_adjustments, so a repeated event
 * counts once. Results use the webhook's outcome words.
 */

export type AdjustmentOutcome = { status: 'processed' | 'ignored' | 'rejected'; reason?: string }

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

export type RazorpayRefund = { id?: string; payment_id?: string; amount?: number | string; currency?: string; status?: string; notes?: any }
export type RazorpayDispute = { id?: string; payment_id?: string; amount?: number | string; currency?: string; reason_code?: string; status?: string }

const DISPUTE_STATUS: Record<string, 'open' | 'won' | 'lost' | 'closed'> = {
  'payment.dispute.created': 'open',
  'payment.dispute.under_review': 'open',
  'payment.dispute.action_required': 'open',
  'payment.dispute.won': 'won',
  'payment.dispute.lost': 'lost',
  'payment.dispute.closed': 'closed',
}

export function isDisputeEvent(eventType: string) {
  return eventType in DISPUTE_STATUS
}

/** Saves a failed payment attempt for an order we created. */
export async function recordFailedPayment(payment: RazorpayPayment & { error_description?: string; error_code?: string }): Promise<AdjustmentOutcome> {
  if (!payment.id || !payment.order_id) return { status: 'ignored', reason: 'Failed payment has no ids' }
  const [order] = await db.select().from(paymentOrders).where(eq(paymentOrders.razorpayOrderId, payment.order_id)).limit(1)
  if (!order) return { status: 'ignored', reason: 'Failed payment for an order we did not create' }
  await db
    .insert(payments)
    .values({
      userId: order.userId,
      provider: 'razorpay',
      razorpayPaymentId: payment.id,
      razorpayOrderId: payment.order_id,
      amount: String(Number(payment.amount ?? order.amountMinor)),
      amountMinor: Number(payment.amount ?? order.amountMinor),
      currency: payment.currency ?? order.currency,
      status: 'failed',
      description: `Failed payment (${order.planType})`,
      metadata: { planType: order.planType, error: payment.error_description ?? null, errorCode: payment.error_code ?? null },
    })
    .onConflictDoNothing({ target: payments.razorpayPaymentId })
  return { status: 'processed', reason: payment.error_description ?? 'Payment failed' }
}

/** Takes back the time one payment bought, once. Returns the new end of Premium. */
async function removeGrantedAccess(tx: Tx, payment: typeof payments.$inferSelect, why: 'refunded' | 'dispute_lost') {
  const meta = (payment.metadata ?? {}) as Record<string, any>
  if (meta.accessRemoved || !payment.userId) return null
  const from = meta.grantedFrom ? new Date(meta.grantedFrom) : null
  const to = meta.grantedTo ? new Date(meta.grantedTo) : null
  const now = new Date()

  const [user] = await tx
    .select({ subscriptionEndsAt: users.subscriptionEndsAt })
    .from(users)
    .where(eq(users.id, payment.userId))
    .for('update')
  const [ent] = await tx
    .select()
    .from(entitlements)
    .where(and(eq(entitlements.userId, payment.userId), eq(entitlements.feature, 'premium')))
    .for('update')

  const currentEnd = ent?.endsAt ?? user?.subscriptionEndsAt ?? null
  // Access with no end date was not bought by this payment (for example an admin grant).
  if (!currentEnd) return null
  // Without the record of what was bought (payments from before Stage 7), end access now.
  const length = from && to ? to.getTime() - from.getTime() : Number.POSITIVE_INFINITY
  const newEnd = new Date(Math.max(now.getTime(), currentEnd.getTime() - length))

  if (ent) {
    await tx.update(entitlements).set({ endsAt: newEnd, updatedAt: now }).where(eq(entitlements.id, ent.id))
  }
  await tx
    .update(users)
    .set({ isPremium: newEnd > now, subscriptionEndsAt: newEnd, updatedAt: now })
    .where(eq(users.id, payment.userId))
  await tx
    .update(payments)
    .set({ metadata: { ...meta, accessRemoved: true }, updatedAt: now })
    .where(eq(payments.id, payment.id))
  await tx.insert(subscriptionHistory).values({
    userId: payment.userId,
    action: why,
    startDate: now,
    endDate: newEnd,
    planName: typeof meta.planType === 'string' ? meta.planType : null,
    amount: payment.amountMinor,
    currency: payment.currency ?? undefined,
    razorpayOrderId: payment.razorpayOrderId,
    notes: why === 'refunded' ? 'Full refund: the time this payment bought was removed.' : 'Dispute lost: the time this payment bought was removed.',
  })
  return newEnd
}

async function lockPayment(tx: Tx, razorpayPaymentId: string) {
  const [row] = await tx.select().from(payments).where(eq(payments.razorpayPaymentId, razorpayPaymentId)).for('update')
  return row ?? null
}

/** refund.created, refund.processed, refund.failed. */
export async function applyRefundEvent(eventType: string, refund: RazorpayRefund): Promise<AdjustmentOutcome> {
  if (!refund.id || !refund.payment_id) return { status: 'rejected', reason: 'Refund event has no refund or payment id' }
  const status = eventType === 'refund.processed' ? 'processed' : eventType === 'refund.failed' ? 'failed' : 'pending'
  const amount = Number(refund.amount)
  if (!Number.isInteger(amount) || amount <= 0) return { status: 'rejected', reason: 'Refund amount is not a positive whole number' }

  return db.transaction(async (tx) => {
    const payment = await lockPayment(tx, refund.payment_id!)
    if (!payment) return { status: 'rejected' as const, reason: 'Refund for a payment we have no record of' }

    const [existing] = await tx.select().from(paymentAdjustments).where(eq(paymentAdjustments.razorpayId, refund.id!)).for('update')
    if (existing?.status === 'processed') return { status: 'ignored' as const, reason: 'Refund already counted' }

    const now = new Date()
    if (existing) {
      await tx.update(paymentAdjustments).set({ status, amountMinor: amount, updatedAt: now }).where(eq(paymentAdjustments.id, existing.id))
    } else {
      await tx.insert(paymentAdjustments).values({
        paymentId: payment.id,
        userId: payment.userId,
        kind: 'refund',
        razorpayId: refund.id!,
        amountMinor: amount,
        currency: refund.currency ?? payment.currency ?? 'INR',
        status,
      })
    }
    if (status !== 'processed') return { status: 'processed' as const }

    const refunded = Math.min(payment.amountMinor, payment.refundedMinor + amount)
    const full = refunded >= payment.amountMinor
    await tx
      .update(payments)
      .set({ refundedMinor: refunded, status: full ? 'refunded' : 'partially_refunded', updatedAt: now })
      .where(eq(payments.id, payment.id))
    if (full) await removeGrantedAccess(tx, { ...payment, refundedMinor: refunded }, 'refunded')
    return { status: 'processed' as const }
  })
}

/** payment.dispute.* events. */
export async function applyDisputeEvent(eventType: string, dispute: RazorpayDispute): Promise<AdjustmentOutcome> {
  const status = DISPUTE_STATUS[eventType]
  if (!status || !dispute.id || !dispute.payment_id) return { status: 'rejected', reason: 'Dispute event has no dispute or payment id' }

  return db.transaction(async (tx) => {
    const payment = await lockPayment(tx, dispute.payment_id!)
    if (!payment) return { status: 'rejected' as const, reason: 'Dispute for a payment we have no record of' }

    const now = new Date()
    const amount = Number(dispute.amount ?? payment.amountMinor)
    await tx
      .insert(paymentAdjustments)
      .values({
        paymentId: payment.id,
        userId: payment.userId,
        kind: 'dispute',
        razorpayId: dispute.id!,
        amountMinor: Number.isFinite(amount) ? amount : payment.amountMinor,
        currency: dispute.currency ?? payment.currency ?? 'INR',
        status,
        reason: dispute.reason_code ?? null,
      })
      .onConflictDoUpdate({ target: paymentAdjustments.razorpayId, set: { status, updatedAt: now } })

    const paymentStatus = status === 'open' ? 'disputed' : status === 'lost' ? 'dispute_lost' : payment.refundedMinor > 0 ? 'partially_refunded' : 'succeeded'
    await tx.update(payments).set({ status: paymentStatus, updatedAt: now }).where(eq(payments.id, payment.id))
    if (status === 'lost') await removeGrantedAccess(tx, payment, 'dispute_lost')
    return { status: 'processed' as const }
  })
}

/**
 * Support starts a refund from admin. Razorpay sends refund.processed later, which is when the
 * money is counted and, for a full refund, the time is taken back.
 */
export async function startRefund(
  input: { paymentId: string; amountMinor?: number; reason: string; adminEmail: string },
  gateway: PaymentGateway = razorpayGateway
): Promise<{ ok: true; refundId: string; amountMinor: number } | { ok: false; error: string; status: number }> {
  const [payment] = await db.select().from(payments).where(eq(payments.id, input.paymentId)).limit(1)
  if (!payment?.razorpayPaymentId) return { ok: false, error: 'Payment not found', status: 404 }
  if (!['succeeded', 'partially_refunded'].includes(payment.status)) {
    return { ok: false, error: `A ${payment.status.replace('_', ' ')} payment cannot be refunded`, status: 409 }
  }
  const pending = await db
    .select({ total: sql<number>`coalesce(sum(${paymentAdjustments.amountMinor}), 0)::int` })
    .from(paymentAdjustments)
    .where(and(eq(paymentAdjustments.paymentId, payment.id), eq(paymentAdjustments.kind, 'refund'), eq(paymentAdjustments.status, 'pending')))
  const left = payment.amountMinor - payment.refundedMinor - (pending[0]?.total ?? 0)
  const amount = input.amountMinor ?? left
  if (!Number.isInteger(amount) || amount <= 0 || amount > left) {
    return { ok: false, error: `Refund must be a whole amount between 1 and ${left} (minor units)`, status: 400 }
  }

  const refund = await gateway.refundPayment(payment.razorpayPaymentId, {
    amount,
    notes: { reason: input.reason.slice(0, 200), requestedBy: input.adminEmail },
  })
  await db
    .insert(paymentAdjustments)
    .values({
      paymentId: payment.id,
      userId: payment.userId,
      kind: 'refund',
      razorpayId: refund.id,
      amountMinor: amount,
      currency: payment.currency ?? 'INR',
      status: 'pending',
      reason: input.reason,
      requestedBy: input.adminEmail,
    })
    .onConflictDoNothing({ target: paymentAdjustments.razorpayId })
  logger.info('Refund started', { paymentId: payment.id, refundId: refund.id, amount })
  return { ok: true, refundId: refund.id, amountMinor: amount }
}
