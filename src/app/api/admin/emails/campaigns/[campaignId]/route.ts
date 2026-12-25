/**
 * One admin email campaign (ADM-01).
 *
 * GET returns it with current counts.
 * POST { action } changes it:
 *   start         save the recipient list and begin sending
 *   pause/resume  stop and carry on; nobody is emailed twice
 *   cancel        stop for good; people not yet emailed are left out
 *   retry_failed  queue the emails the provider did not accept
 *   send_batch    send the next few emails (the admin page calls this while open)
 *   test          send one copy to the signed-in admin; not counted
 */

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { adminActivityLogs, emailCampaigns } from '@/db/schema'
import { requireAdmin } from '@/lib/admin-auth'
import { CampaignStateError, changeCampaign, sendNextBatch, sendTestEmail } from '@/lib/email-campaigns'

export const maxDuration = 30

type Context = { params: Promise<{ campaignId: string }> }

const bodySchema = z.object({
  action: z.enum(['start', 'pause', 'resume', 'cancel', 'retry_failed', 'send_batch', 'test']),
})

async function load(campaignId: string) {
  if (!z.string().uuid().safeParse(campaignId).success) return undefined
  const [campaign] = await db.select().from(emailCampaigns).where(eq(emailCampaigns.id, campaignId)).limit(1)
  return campaign
}

export async function GET(request: NextRequest, { params }: Context) {
  const admin = await requireAdmin(request, { permission: 'canManageSystem' })
  if (admin instanceof NextResponse) return admin
  const campaign = await load((await params).campaignId)
  if (!campaign) return NextResponse.json({ success: false, error: 'Campaign not found' }, { status: 404 })
  return NextResponse.json({ success: true, campaign })
}

export async function POST(request: NextRequest, { params }: Context) {
  const admin = await requireAdmin(request, { permission: 'canManageSystem' })
  if (admin instanceof NextResponse) return admin

  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: 'Choose an action' }, { status: 400 })
  }
  const campaign = await load((await params).campaignId)
  if (!campaign) return NextResponse.json({ success: false, error: 'Campaign not found' }, { status: 404 })
  const { action } = parsed.data

  try {
    if (action === 'send_batch') {
      return NextResponse.json({ success: true, campaign: (await sendNextBatch(campaign.id)) ?? campaign })
    }

    if (action === 'test') {
      if (!admin.email) return NextResponse.json({ success: false, error: 'Your account has no email address' }, { status: 400 })
      const ok = await sendTestEmail(campaign, { id: admin.userId, email: admin.email })
      if (!ok) return NextResponse.json({ success: false, error: 'The email service did not accept the test email' }, { status: 502 })
      return NextResponse.json({ success: true, campaign, testSentTo: admin.email })
    }

    const updated = await changeCampaign(campaign.id, action)
    await db.insert(adminActivityLogs).values({
      adminId: admin.userId,
      action: `email_campaign_${action}`,
      targetType: 'email_campaign',
      targetId: campaign.id,
      metadata: { recipientCount: updated.recipientCount },
    })
    return NextResponse.json({ success: true, campaign: updated })
  } catch (error) {
    if (error instanceof CampaignStateError) {
      return NextResponse.json({ success: false, error: error.message }, { status: 409 })
    }
    console.error('Email campaign action error:', error)
    return NextResponse.json({ success: false, error: 'Could not update the campaign' }, { status: 500 })
  }
}
