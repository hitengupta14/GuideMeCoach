import { NextRequest, NextResponse } from 'next/server'
import { and, desc, eq, gte, lt } from 'drizzle-orm'
import { db } from '@/db'
import { users } from '@/db/schema'
import { payments } from '@/db/schema-mobile'
import { requireAdmin } from '@/lib/admin-auth'
import { withApiTelemetry } from '@/lib/api-telemetry'
import { addDays, dayKey, zonedTime } from '@/lib/metrics/training'
import { revenueSummary } from '@/lib/revenue'

const BUSINESS_ZONE = 'Asia/Kolkata'
const isDay = (v: string | null): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)))

/**
 * GET /api/admin/billing?from=YYYY-MM-DD&to=YYYY-MM-DD
 * Revenue, refunds and passes for whole days in India time, both days included (ADM-03).
 * Defaults to the last 30 days. Also lists the payments in the period for support.
 */
export const GET = withApiTelemetry(
  async (request: NextRequest) => {
    const admin = await requireAdmin(request, { permission: 'canManageSubscriptions' })
    if (admin instanceof NextResponse) return admin

    const params = new URL(request.url).searchParams
    const today = dayKey(new Date(), BUSINESS_ZONE)
    const fromDay = isDay(params.get('from')) ? params.get('from')! : addDays(today, -29)
    const toDay = isDay(params.get('to')) ? params.get('to')! : today
    if (fromDay > toDay) return NextResponse.json({ error: 'The start date is after the end date' }, { status: 400 })

    const from = zonedTime(fromDay, 0, BUSINESS_ZONE)
    const to = zonedTime(addDays(toDay, 1), 0, BUSINESS_ZONE)

    const [summary, recent] = await Promise.all([
      revenueSummary(from, to),
      db
        .select({
          id: payments.id,
          createdAt: payments.createdAt,
          status: payments.status,
          amountMinor: payments.amountMinor,
          refundedMinor: payments.refundedMinor,
          currency: payments.currency,
          razorpayPaymentId: payments.razorpayPaymentId,
          metadata: payments.metadata,
          email: users.email,
          name: users.name,
        })
        .from(payments)
        .leftJoin(users, eq(users.id, payments.userId))
        .where(and(gte(payments.createdAt, from), lt(payments.createdAt, to)))
        .orderBy(desc(payments.createdAt))
        .limit(100),
    ])

    return NextResponse.json({
      success: true,
      data: {
        period: { from: fromDay, to: toDay, timeZone: BUSINESS_ZONE },
        summary,
        payments: recent.map(({ metadata, ...p }) => ({
          ...p,
          planType: (metadata as any)?.planType ?? null,
          error: p.status === 'failed' ? (metadata as any)?.error ?? null : null,
        })),
      },
    })
  },
  { name: 'admin.billing' }
)
