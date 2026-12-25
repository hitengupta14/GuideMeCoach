import 'server-only'

import { and, eq, gte, lte, sql } from 'drizzle-orm'
import { db } from '@/db'
import { entitlements, subscriptionHistory, users } from '@/db/schema'
import { paymentOrders, payments } from '@/db/schema-mobile'
import { isEntitlementsAvailable } from '@/lib/entitlements'
import { sendPaymentSuccessEmail } from '@/lib/email'
import { logger } from '@/lib/logger'
import { LEGACY_PRICES, PLAN_PRICES, PLAN_TYPES, TIER_CURRENCY, isPlanType, type PlanType, type PricingTier } from '@/lib/plans'
import { getRazorpayInstance } from '@/lib/razorpay'

/**
 * Premium is granted in one place only: `activatePayment`. The webhook, the checkout
 * verification call and the reconciliation job all end up here.
 *
 * Temporary problems (database or Razorpay unreachable) throw, so the caller can retry.
 * Permanent problems return `rejected` with a reason, because a retry cannot fix them.
 */

export type RazorpayPayment = {
  id?: string
  order_id?: string
  status?: string
  amount?: number | string
  currency?: string
  method?: string
  card?: { issuer_country?: string } | null
}

/** The few Razorpay calls used here; tests pass their own. */
export type PaymentGateway = {
  fetchPayment(id: string): Promise<RazorpayPayment>
  fetchOrder(id: string): Promise<{
    id: string
    amount: number | string
    currency: string
    notes?: Record<string, unknown> | null
  }>
  fetchOrderPayments(id: string): Promise<RazorpayPayment[]>
  /** Starts a refund; Razorpay confirms it later with a refund.processed event. */
  refundPayment(
    id: string,
    input: { amount: number; notes?: Record<string, string> }
  ): Promise<{ id: string; amount: number | string; currency: string; status?: string }>
}

export const razorpayGateway: PaymentGateway = {
  fetchPayment: async (id) => (await getRazorpayInstance().payments.fetch(id)) as RazorpayPayment,
  fetchOrder: async (id) => (await getRazorpayInstance().orders.fetch(id)) as any,
  fetchOrderPayments: async (id) =>
    ((await getRazorpayInstance().orders.fetchPayments(id)) as any).items ?? [],
  refundPayment: async (id, input) => (await getRazorpayInstance().payments.refund(id, input as any)) as any,
}

export type ActivationResult =
  | { outcome: 'applied'; userId: string; planType: PlanType; endsAt: Date }
  | { outcome: 'already_applied'; userId: string | null }
  | { outcome: 'not_captured' }
  | { outcome: 'rejected'; reason: string }

type OrderRow = typeof paymentOrders.$inferSelect

const rejected = (reason: string) => ({ outcome: 'rejected' as const, reason })

function isNotFound(error: unknown) {
  const status = Number((error as any)?.statusCode)
  return status === 400 || status === 404
}

export async function recordPaymentOrder(input: {
  userId: string
  razorpayOrderId: string
  planType: PlanType
  amountMinor: number
  currency: string
  metadata?: Record<string, unknown>
}) {
  await db
    .insert(paymentOrders)
    .values({ ...input, metadata: input.metadata ?? {} })
    .onConflictDoNothing({ target: paymentOrders.razorpayOrderId })
}

async function findOrder(orderId: string): Promise<OrderRow | null> {
  const [row] = await db
    .select()
    .from(paymentOrders)
    .where(eq(paymentOrders.razorpayOrderId, orderId))
    .limit(1)
  return row ?? null
}

/**
 * Orders created before `payment_orders` existed have no local row. Only our server can set
 * the notes on an order, so they are trusted if the amount is a price we actually charge.
 */
async function recoverOrder(orderId: string, gateway: PaymentGateway): Promise<OrderRow | null> {
  let order
  try {
    order = await gateway.fetchOrder(orderId)
  } catch (error) {
    if (isNotFound(error)) return null
    throw error
  }

  const userId = order.notes?.userId
  const planType = order.notes?.planType
  if (typeof userId !== 'string' || !isPlanType(planType)) return null

  const known: Array<{ planType: PlanType; amount: number; currency: string; tier: PricingTier }> = [
    ...(['india', 'international'] as PricingTier[]).flatMap((t) =>
      PLAN_TYPES.map((p) => ({ planType: p, amount: PLAN_PRICES[t][p], currency: TIER_CURRENCY[t], tier: t }))
    ),
    ...LEGACY_PRICES,
  ]
  const tier = known.find(
    (k) => k.planType === planType && k.amount === Number(order.amount) && k.currency === order.currency
  )?.tier
  if (!tier) return null

  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1)
  if (!user) return null

  await recordPaymentOrder({
    userId,
    razorpayOrderId: orderId,
    planType,
    amountMinor: Number(order.amount),
    currency: order.currency,
    metadata: { tier, recovered: true },
  })
  return findOrder(orderId)
}

function addPlanDuration(from: Date, planType: PlanType): Date {
  const next = new Date(from)
  if (planType === 'premium-yearly') next.setFullYear(next.getFullYear() + 1)
  else next.setMonth(next.getMonth() + 1)
  return next
}

/** `payment` must come from a signed webhook or from Razorpay's API, never from a browser. */
export async function activatePayment(
  payment: RazorpayPayment,
  gateway: PaymentGateway = razorpayGateway
): Promise<ActivationResult> {
  const paymentId = payment.id
  const orderId = payment.order_id
  if (!paymentId || !orderId) return rejected('Payment has no payment id or order id')
  if (payment.status !== 'captured') return { outcome: 'not_captured' }

  const known = (await findOrder(orderId)) ?? (await recoverOrder(orderId, gateway))
  if (!known) return rejected('Order is not one we created')

  const entitlementsAvailable = await isEntitlementsAvailable()
  const now = new Date()
  const country =
    payment.card?.issuer_country?.toUpperCase() ?? (payment.method === 'upi' ? 'IN' : undefined)

  const result = await db.transaction(async (tx) => {
    // Lock the order so a webhook and a verification call cannot both apply it.
    const [order] = await tx
      .select()
      .from(paymentOrders)
      .where(eq(paymentOrders.id, known.id))
      .for('update')

    if (!order.userId) return rejected('The account for this order was deleted')
    if (!isPlanType(order.planType)) return rejected('Order has an unknown plan')
    if (order.status === 'paid') {
      return order.razorpayPaymentId === paymentId
        ? { outcome: 'already_applied' as const, userId: order.userId }
        : rejected('Order was already paid by a different payment')
    }
    if (Number(payment.amount) !== order.amountMinor || payment.currency !== order.currency) {
      return rejected('Amount or currency does not match the order')
    }

    const { userId, planType } = order
    const tier = order.metadata.tier as PricingTier | undefined
    const details = {
      planType,
      tier,
      pricingReason: order.metadata.pricingReason,
      displayRegion: order.metadata.displayRegion,
      pricingMismatchAttempt: Boolean(
        order.metadata.displayRegion && tier && order.metadata.displayRegion !== tier
      ),
    }

    // Lock the user before inserting rows that refer to them. The other way round, two
    // purchases at the same moment can block each other.
    const [user] = await tx
      .select({
        isPremium: users.isPremium,
        subscriptionEndsAt: users.subscriptionEndsAt,
        billingCountry: users.billingCountry,
        pricingTier: users.pricingTier,
        email: users.email,
        name: users.name,
      })
      .from(users)
      .where(eq(users.id, userId))
      .for('update')

    await tx
      .update(paymentOrders)
      .set({ status: 'paid', razorpayPaymentId: paymentId, updatedAt: now })
      .where(eq(paymentOrders.id, order.id))

    const currentEnd = user.isPremium ? user.subscriptionEndsAt : null
    const isExtension = Boolean(currentEnd && currentEnd > now)
    const grantedFrom = isExtension ? (currentEnd as Date) : now
    const endsAt = addPlanDuration(grantedFrom, planType)

    const inserted = await tx
      .insert(payments)
      .values({
        userId,
        provider: 'razorpay',
        razorpayPaymentId: paymentId,
        razorpayOrderId: orderId,
        amount: String(order.amountMinor),
        amountMinor: order.amountMinor,
        currency: order.currency,
        status: 'succeeded',
        description: `Razorpay payment (${planType})`,
        // The time this payment bought, so a refund can take back exactly that (PAY-06).
        metadata: { ...details, grantedFrom: grantedFrom.toISOString(), grantedTo: endsAt.toISOString() },
        detectedCountry: country,
        chargedCurrency: order.currency,
        chargedAmount: (order.amountMinor / 100).toFixed(2),
      })
      .onConflictDoNothing({ target: payments.razorpayPaymentId })
      .returning({ id: payments.id })
    // Already granted by the version of the webhook that predates `payment_orders`.
    if (inserted.length === 0) return { outcome: 'already_applied' as const, userId }

    if (entitlementsAvailable) {
      const metadata = {
        ...details,
        provider: 'razorpay',
        razorpayPaymentId: paymentId,
        razorpayOrderId: orderId,
      }
      await tx
        .insert(entitlements)
        .values({
          userId,
          feature: 'premium',
          source: 'razorpay_webhook',
          startsAt: now,
          endsAt,
          metadata,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [entitlements.userId, entitlements.feature],
          set: {
            source: 'razorpay_webhook',
            startsAt: now,
            // Never shorten access. No end date means it does not expire.
            endsAt: sql`CASE
              WHEN ${entitlements.endsAt} IS NULL THEN NULL
              ELSE GREATEST(${entitlements.endsAt}, ${endsAt.toISOString()}::timestamp)
            END`,
            metadata,
            updatedAt: now,
          },
        })
    }

    await tx
      .update(users)
      .set({
        isPremium: true,
        subscriptionEndsAt: endsAt,
        pendingPlanType: null,
        pendingPlanStartsAt: null,
        updatedAt: now,
        ...(!user.billingCountry && country ? { billingCountry: country } : {}),
        ...(!user.pricingTier && tier ? { pricingTier: tier } : {}),
      })
      .where(eq(users.id, userId))

    await tx.insert(subscriptionHistory).values({
      userId,
      action: isExtension ? 'renewed' : 'purchased',
      startDate: now,
      endDate: endsAt,
      planName: planType,
      amount: order.amountMinor,
      currency: order.currency,
      razorpayOrderId: orderId,
      notes: 'Razorpay payment captured',
    })

    return {
      outcome: 'applied' as const,
      userId,
      planType,
      endsAt,
      amountMinor: order.amountMinor,
      currency: order.currency,
      email: user.email,
      name: user.name,
    }
  })

  if (result.outcome !== 'applied') return result

  logger.info('Payment applied', { userId: result.userId, paymentId, planType: result.planType })
  // Access is already saved; a failed receipt must not undo it or trigger a retry.
  try {
    await sendPaymentSuccessEmail({
      email: result.email,
      name: result.name || 'User',
      planType: result.planType,
      amount: result.amountMinor,
      currency: result.currency,
      subscriptionEndsAt: result.endsAt.toISOString(),
    })
  } catch (error) {
    logger.error('Payment receipt email failed', error, { userId: result.userId, paymentId })
  }
  return {
    outcome: 'applied',
    userId: result.userId,
    planType: result.planType,
    endsAt: result.endsAt,
  }
}

/** Finds paid orders that were never activated, for example because a webhook was lost. */
export async function reconcilePayments(
  gateway: PaymentGateway = razorpayGateway,
  now: Date = new Date()
) {
  const minutes = (n: number) => new Date(now.getTime() - n * 60_000)
  const open = await db
    .select({ orderId: paymentOrders.razorpayOrderId })
    .from(paymentOrders)
    .where(
      and(
        eq(paymentOrders.status, 'created'),
        lte(paymentOrders.createdAt, minutes(10)),
        gte(paymentOrders.createdAt, minutes(7 * 24 * 60))
      )
    )
    .orderBy(paymentOrders.createdAt)
    .limit(200)

  const summary = { checked: open.length, activated: 0, rejected: 0, failed: 0 }
  for (const { orderId } of open) {
    try {
      const captured = (await gateway.fetchOrderPayments(orderId)).find(
        (p) => p.status === 'captured'
      )
      if (!captured) continue
      const result = await activatePayment({ ...captured, order_id: orderId }, gateway)
      if (result.outcome === 'applied') summary.activated++
      if (result.outcome === 'rejected') {
        summary.rejected++
        logger.error('Captured payment could not be activated', new Error(result.reason), { orderId })
      }
    } catch (error) {
      summary.failed++
      logger.error('Payment reconciliation failed for an order', error, { orderId })
    }
  }
  return summary
}
