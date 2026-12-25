import 'server-only'

import { and, eq, gt, gte, inArray, isNull, lt, lte, ne, or, sql } from 'drizzle-orm'
import { db } from '@/db'
import { entitlements, users } from '@/db/schema'
import { paymentAdjustments, payments } from '@/db/schema-mobile'

/**
 * Business figures from payments and entitlements (ADM-03), never from the old users.isPremium
 * flag, which also counted free admin grants.
 *
 * For a period [from, to):
 * - gross: payments captured in the period (by payment time, as Razorpay reports them),
 * - refunds: refunds Razorpay processed in the period (by refund time),
 * - disputes lost: money taken back by lost disputes in the period,
 * - net = gross - refunds - disputes lost, per currency (rupees and dollars are never added).
 */

/** Statuses of payments whose money was captured, whatever happened afterwards. */
export const CAPTURED_STATUSES = ['succeeded', 'partially_refunded', 'refunded', 'disputed', 'dispute_lost']

export interface CurrencyTotals {
  currency: string
  payments: number
  grossMinor: number
  refundsMinor: number
  disputesLostMinor: number
  netMinor: number
}

export interface RevenueSummary {
  from: string
  to: string
  totals: CurrencyTotals[]
  failedPayments: number
  payingPeople: number
  firstTimeBuyers: number
  signups: number
  signupsWhoBought: number
  passes: { paidActive: number; grantedActive: number; endingIn7Days: number }
}

export async function revenueSummary(from: Date, to: Date, now: Date = new Date()): Promise<RevenueSummary> {
  const inPeriod = (col: any) => and(gte(col, from), lt(col, to))

  const [gross, adjustments, failed, payers, firstTime, signups, signupsWhoBought, passes] = await Promise.all([
    db
      .select({
        currency: payments.currency,
        count: sql<number>`count(*)::int`,
        sum: sql<number>`coalesce(sum(${payments.amountMinor}), 0)::int`,
      })
      .from(payments)
      .where(and(inArray(payments.status, CAPTURED_STATUSES), inPeriod(payments.createdAt)))
      .groupBy(payments.currency),
    db
      .select({
        currency: paymentAdjustments.currency,
        kind: paymentAdjustments.kind,
        sum: sql<number>`coalesce(sum(${paymentAdjustments.amountMinor}), 0)::int`,
      })
      .from(paymentAdjustments)
      .where(
        and(
          or(
            and(eq(paymentAdjustments.kind, 'refund'), eq(paymentAdjustments.status, 'processed')),
            and(eq(paymentAdjustments.kind, 'dispute'), eq(paymentAdjustments.status, 'lost'))
          ),
          inPeriod(paymentAdjustments.updatedAt)
        )
      )
      .groupBy(paymentAdjustments.currency, paymentAdjustments.kind),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(payments)
      .where(and(eq(payments.status, 'failed'), inPeriod(payments.createdAt))),
    db
      .select({ count: sql<number>`count(distinct ${payments.userId})::int` })
      .from(payments)
      .where(and(inArray(payments.status, CAPTURED_STATUSES), inPeriod(payments.createdAt))),
    // People whose first captured payment ever falls in the period.
    db.execute<{ count: number }>(sql`
      select count(*)::int as count from (
        select ${payments.userId} as user_id, min(${payments.createdAt}) as first_paid
        from ${payments}
        where ${inArray(payments.status, CAPTURED_STATUSES)} and ${payments.userId} is not null
        group by ${payments.userId}
      ) firsts
      where first_paid >= ${from} and first_paid < ${to}
    `),
    db.select({ count: sql<number>`count(*)::int` }).from(users).where(inPeriod(users.createdAt)),
    db
      .select({ count: sql<number>`count(distinct ${users.id})::int` })
      .from(users)
      .innerJoin(payments, eq(payments.userId, users.id))
      .where(and(inPeriod(users.createdAt), inArray(payments.status, CAPTURED_STATUSES))),
    db
      .select({
        granted: sql<boolean>`${entitlements.source} = 'admin_grant'`,
        endsSoon: sql<boolean>`${entitlements.endsAt} is not null and ${entitlements.endsAt} <= ${new Date(now.getTime() + 7 * 86_400_000)}`,
        count: sql<number>`count(*)::int`,
      })
      .from(entitlements)
      .where(
        and(
          eq(entitlements.feature, 'premium'),
          lte(entitlements.startsAt, now),
          or(isNull(entitlements.endsAt), gt(entitlements.endsAt, now)),
          ne(entitlements.source, 'admin_cancel')
        )
      )
      .groupBy(sql`1`, sql`2`),
  ])

  const byCurrency = new Map<string, CurrencyTotals>()
  const totalsFor = (currency: string | null) => {
    const c = currency ?? 'INR'
    if (!byCurrency.has(c)) byCurrency.set(c, { currency: c, payments: 0, grossMinor: 0, refundsMinor: 0, disputesLostMinor: 0, netMinor: 0 })
    return byCurrency.get(c)!
  }
  for (const g of gross) {
    const t = totalsFor(g.currency)
    t.payments += g.count
    t.grossMinor += g.sum
  }
  for (const a of adjustments) {
    const t = totalsFor(a.currency)
    if (a.kind === 'refund') t.refundsMinor += a.sum
    else t.disputesLostMinor += a.sum
  }
  for (const t of byCurrency.values()) t.netMinor = t.grossMinor - t.refundsMinor - t.disputesLostMinor

  const passCounts = { paidActive: 0, grantedActive: 0, endingIn7Days: 0 }
  for (const p of passes) {
    if (p.granted) passCounts.grantedActive += p.count
    else {
      passCounts.paidActive += p.count
      if (p.endsSoon) passCounts.endingIn7Days += p.count
    }
  }

  return {
    from: from.toISOString(),
    to: to.toISOString(),
    totals: [...byCurrency.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
    failedPayments: failed[0]?.count ?? 0,
    payingPeople: payers[0]?.count ?? 0,
    firstTimeBuyers: Number((firstTime as any)[0]?.count ?? (firstTime as any).rows?.[0]?.count ?? 0),
    signups: signups[0]?.count ?? 0,
    signupsWhoBought: signupsWhoBought[0]?.count ?? 0,
    passes: passCounts,
  }
}

/** Active Premium people, split into paid passes and free grants (for the dashboard). */
export async function activePremiumCounts(now: Date = new Date()) {
  const s = await revenueSummary(now, now, now)
  return s.passes
}
