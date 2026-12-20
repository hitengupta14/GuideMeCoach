/**
 * Cron job: activates payments that were captured but never applied, and reports webhooks
 * that still need attention. Runs daily from vercel.json and is safe to run at any time.
 */
import { NextRequest, NextResponse } from 'next/server'
import { inArray, sql } from 'drizzle-orm'
import { db } from '@/db'
import { paymentWebhookEvents } from '@/db/schema-mobile'
import { logger } from '@/lib/logger'
import { reconcilePayments } from '@/lib/payments'
import { withApiTelemetry } from '@/lib/api-telemetry'

export const dynamic = 'force-dynamic'

async function paymentReconciliationCron(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const summary = await reconcilePayments()
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(paymentWebhookEvents)
    .where(inArray(paymentWebhookEvents.status, ['failed', 'rejected']))

  const result = { ...summary, webhooksNeedingAttention: count }
  if (count > 0 || summary.failed > 0 || summary.rejected > 0) {
    logger.error('Payments need attention', new Error('Unresolved payments'), result)
  } else {
    logger.info('Payment reconciliation finished', result)
  }
  return NextResponse.json({ success: true, ...result })
}

export const GET = withApiTelemetry(paymentReconciliationCron, { name: 'cron.payment-reconciliation' })
