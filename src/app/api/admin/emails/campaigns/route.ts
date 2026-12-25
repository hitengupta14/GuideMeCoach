/**
 * Admin email campaigns (ADM-01).
 *
 * GET lists campaigns; with ?segment= (and &days=) it also says how many people that audience
 * reaches today, leaving out anyone who turned off news emails.
 * POST saves a draft. Nothing is sent until the campaign is started from
 * /api/admin/emails/campaigns/[campaignId]. (Before Stage 7, POST sent to everyone at once.)
 */

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { desc } from 'drizzle-orm'
import { db } from '@/db'
import { adminActivityLogs, emailCampaigns } from '@/db/schema'
import { requireAdmin } from '@/lib/admin-auth'
import { audienceSize } from '@/lib/email-campaigns'

const audienceSchema = z.object({
  segment: z.enum(['all', 'premium', 'inactive', 'new_users']),
  days: z.coerce.number().int().min(1).max(365).optional(),
})

const createCampaignSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    subject: z.string().trim().min(1).max(200),
    content: z.string().trim().min(1).max(20_000),
    audience: audienceSchema,
  })
  .strict()

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request, { permission: 'canManageSystem' })
  if (admin instanceof NextResponse) return admin

  try {
    const params = request.nextUrl.searchParams
    let reach: number | undefined
    if (params.get('segment')) {
      const audience = audienceSchema.safeParse({ segment: params.get('segment'), days: params.get('days') ?? undefined })
      if (!audience.success) {
        return NextResponse.json({ success: false, error: 'Choose a valid audience' }, { status: 400 })
      }
      reach = await audienceSize(audience.data)
    }
    const campaigns = await db.select().from(emailCampaigns).orderBy(desc(emailCampaigns.createdAt)).limit(100)
    return NextResponse.json({ success: true, campaigns, ...(reach !== undefined ? { reach } : {}) })
  } catch (error) {
    console.error('Email campaigns GET error:', error)
    return NextResponse.json({ success: false, error: 'Failed to load campaigns' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const admin = await requireAdmin(request, { permission: 'canManageSystem' })
  if (admin instanceof NextResponse) return admin

  const parsed = createCampaignSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: 'Invalid campaign payload', issues: parsed.error.issues }, { status: 400 })
  }

  try {
    const [campaign] = await db
      .insert(emailCampaigns)
      .values({ createdByAdminId: admin.userId, ...parsed.data, status: 'draft' })
      .returning()
    await db.insert(adminActivityLogs).values({
      adminId: admin.userId,
      action: 'email_campaign_created',
      targetType: 'email_campaign',
      targetId: campaign.id,
      metadata: { audience: parsed.data.audience },
    })
    return NextResponse.json({ success: true, campaign }, { status: 201 })
  } catch (error) {
    console.error('Email campaigns POST error:', error)
    return NextResponse.json({ success: false, error: 'Failed to save campaign' }, { status: 500 })
  }
}
