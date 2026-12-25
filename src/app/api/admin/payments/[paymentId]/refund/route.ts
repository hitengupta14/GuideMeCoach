import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/db'
import { adminActivityLogs } from '@/db/schema'
import { requireAdmin } from '@/lib/admin-auth'
import { withApiTelemetry } from '@/lib/api-telemetry'
import { logger } from '@/lib/logger'
import { startRefund } from '@/lib/payment-adjustments'

const bodySchema = z
  .object({
    // Minor units (paise or cents). Leave out to refund everything not yet refunded.
    amountMinor: z.number().int().positive().optional(),
    reason: z.string().trim().min(3).max(500),
  })
  .strict()

/**
 * POST /api/admin/payments/:paymentId/refund
 * Asks Razorpay to refund a payment (PAY-06). The refund is recorded as pending; Razorpay's
 * refund.processed event later counts the money and, for a full refund, ends the time that
 * payment bought.
 */
export const POST = withApiTelemetry(
  async (request: NextRequest, props: { params: Promise<{ paymentId: string }> }) => {
    const admin = await requireAdmin(request, { permission: 'canManageSubscriptions' })
    if (admin instanceof NextResponse) return admin
    const { paymentId } = await props.params

    const parsed = bodySchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json({ error: 'Give a reason (at least 3 characters) and, optionally, an amount in minor units' }, { status: 400 })
    }

    try {
      const result = await startRefund({ paymentId, ...parsed.data, adminEmail: admin.email ?? 'admin' })
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
      await db.insert(adminActivityLogs).values({
        adminId: admin.userId,
        action: 'payment_refund_started',
        targetType: 'payment',
        targetId: paymentId,
        metadata: { refundId: result.refundId, amountMinor: result.amountMinor, reason: parsed.data.reason },
      })
      return NextResponse.json({
        success: true,
        refundId: result.refundId,
        amountMinor: result.amountMinor,
        message: 'Refund requested. It is counted, and access is adjusted, when Razorpay confirms it.',
      })
    } catch (error) {
      logger.error('Admin refund failed', error, { paymentId })
      return NextResponse.json({ error: 'Razorpay did not accept the refund. Try again or refund from the Razorpay dashboard.' }, { status: 502 })
    }
  },
  { name: 'admin.payments.refund' }
)
