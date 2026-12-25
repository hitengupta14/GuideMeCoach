/**
 * Cron job: carry on campaigns still sending (ADM-01).
 *
 * The admin page sends while it is open. If it was closed mid-way, this continues the queue,
 * batch by batch, until the time budget is used. Paused and cancelled campaigns are left alone.
 * Scheduled daily in vercel.json.
 */

import { NextRequest, NextResponse } from 'next/server'
import { campaignsToContinue, sendNextBatch } from '@/lib/email-campaigns'
import { logger } from '@/lib/logger'
import { withApiTelemetry } from '@/lib/api-telemetry'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const TIME_BUDGET_MS = 45_000

function verifyCronSecret(request: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret) {
    logger.error('CRON_SECRET is not set; rejecting cron request')
    return false
  }
  return request.headers.get('authorization') === `Bearer ${cronSecret}`
}

async function handler(request: NextRequest) {
  if (!verifyCronSecret(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const started = Date.now()
  const campaigns = await campaignsToContinue()
  const results: Array<{ id: string; status: string; sent: number; failed: number }> = []
  for (const { id } of campaigns) {
    let campaign = await sendNextBatch(id)
    while (campaign?.status === 'sending' && Date.now() - started < TIME_BUDGET_MS) {
      campaign = await sendNextBatch(id)
    }
    if (campaign) results.push({ id, status: campaign.status, sent: campaign.sentCount, failed: campaign.failedCount })
    if (Date.now() - started >= TIME_BUDGET_MS) break
  }
  return NextResponse.json({ success: true, campaigns: results })
}

export const GET = withApiTelemetry(handler, { name: 'cron.email-campaigns' })
