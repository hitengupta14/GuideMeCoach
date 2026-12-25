import 'server-only'

/**
 * Admin email campaigns, sent as a queue (ADM-01).
 *
 * A campaign starts as a draft. Starting it saves one recipient row per person in the audience,
 * and sendNextBatch sends a few at a time: the admin page calls it while it is open, and a daily
 * job continues any campaign left sending. Because each person's row records whether they were
 * sent to, a campaign can pause, resume or recover from an interruption without emailing anyone
 * twice. Each send also carries an idempotency key, so a send that was interrupted after the
 * provider accepted it is not repeated.
 *
 * Nobody who turned off news emails is included, and that is checked again just before each
 * email, so an unsubscribe during a long campaign is respected. A campaign is "sent" only when
 * every recipient got it; when some failed it is "partly_sent" and the failures can be retried.
 */

import { createHmac, timingSafeEqual } from 'node:crypto'
import { and, eq, gt, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm'
import { db } from '@/db'
import { emailCampaignRecipients, emailCampaigns, entitlements, notificationPreferences, users, workoutSessions } from '@/db/schema'
import { requireJwtSecret } from '@/lib/jwt'
import { getCampaignEmail, sendEmail } from '@/lib/email'

export type CampaignAudience = { segment: 'all' | 'premium' | 'inactive' | 'new_users'; days?: number }
export type CampaignStatus = 'draft' | 'sending' | 'paused' | 'sent' | 'partly_sent' | 'failed' | 'cancelled'
export type CampaignAction = 'start' | 'pause' | 'resume' | 'cancel' | 'retry_failed'
type Campaign = typeof emailCampaigns.$inferSelect
type Sender = typeof sendEmail

/** Sends per call: small, so each request ends well inside a serverless time limit. */
export const BATCH_SIZE = 8
/** Gap between sends, under the email provider's per-second limit. */
const SEND_GAP_MS = 450
/** A claim older than this was interrupted; its rows go back in the queue (the idempotency key stops repeats). */
const STALE_CLAIM_MS = 10 * 60 * 1000

const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '')

// ---- Unsubscribe links -------------------------------------------------------------------------

/** A signed token naming one person, so the link works without signing in and cannot be guessed. */
export function unsubscribeToken(userId: string): string {
  return createHmac('sha256', requireJwtSecret()).update(`unsubscribe:v1:${userId}`).digest('base64url')
}

export function verifyUnsubscribeToken(userId: string, token: string): boolean {
  const expected = Buffer.from(unsubscribeToken(userId))
  const given = Buffer.from(token)
  return expected.length === given.length && timingSafeEqual(expected, given)
}

/** The link in the email: a page with a button, since mail scanners open links on their own. */
export function unsubscribeUrl(userId: string): string {
  return `${appUrl()}/unsubscribe?u=${encodeURIComponent(userId)}&t=${unsubscribeToken(userId)}`
}

/** The List-Unsubscribe address mail apps POST to for one-click unsubscribe (RFC 8058). */
export function oneClickUnsubscribeUrl(userId: string): string {
  return `${appUrl()}/api/email/unsubscribe?u=${encodeURIComponent(userId)}&t=${unsubscribeToken(userId)}`
}

/** Turns off news emails for one person. Safe to call twice. */
export async function unsubscribeFromNews(userId: string) {
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1)
  if (!user) return false
  await db
    .insert(notificationPreferences)
    .values({ userId, marketingEmails: false })
    .onConflictDoUpdate({ target: notificationPreferences.userId, set: { marketingEmails: false, updatedAt: new Date() } })
  return true
}

// ---- Audience ----------------------------------------------------------------------------------

/** People who can be sent news: active, verified, and not opted out (no preferences row means opted in). */
const reachable = and(
  eq(users.status, 'active'),
  eq(users.emailVerified, true),
  or(isNull(notificationPreferences.marketingEmails), eq(notificationPreferences.marketingEmails, true))
)

export async function selectAudience(audience: CampaignAudience, now: Date = new Date()) {
  const since = new Date(now.getTime() - (audience.days ?? 30) * 86_400_000)
  let segment
  if (audience.segment === 'premium') {
    // Premium means a pass active now, from the entitlements that decide access.
    segment = sql`exists (select 1 from ${entitlements} where ${entitlements.userId} = ${users.id}
      and ${entitlements.feature} = 'premium' and ${entitlements.startsAt} <= ${now}
      and (${entitlements.endsAt} is null or ${entitlements.endsAt} > ${now}))`
  } else if (audience.segment === 'new_users') {
    segment = gt(users.createdAt, since)
  } else if (audience.segment === 'inactive') {
    segment = sql`not exists (select 1 from ${workoutSessions} where ${workoutSessions.userId} = ${users.id}
      and ${workoutSessions.completedAt} >= ${since})`
  }
  return db
    .select({ id: users.id, email: users.email })
    .from(users)
    .leftJoin(notificationPreferences, eq(notificationPreferences.userId, users.id))
    .where(segment ? and(reachable, segment) : reachable)
}

// ---- Status changes ----------------------------------------------------------------------------

const ACTIONS: Record<CampaignAction, { from: CampaignStatus[]; to: CampaignStatus }> = {
  start: { from: ['draft'], to: 'sending' },
  pause: { from: ['sending'], to: 'paused' },
  resume: { from: ['paused'], to: 'sending' },
  cancel: { from: ['draft', 'sending', 'paused'], to: 'cancelled' },
  retry_failed: { from: ['partly_sent', 'failed'], to: 'sending' },
}

export class CampaignStateError extends Error {}

/**
 * Applies an admin action. The status changes only if it is still one the action allows, so two
 * admins pressing buttons at once cannot, say, resume a cancelled campaign.
 */
export async function changeCampaign(campaignId: string, action: CampaignAction, now: Date = new Date()): Promise<Campaign> {
  const rule = ACTIONS[action]
  return db.transaction(async (tx) => {
    const [campaign] = await tx
      .update(emailCampaigns)
      .set({ status: rule.to, updatedAt: now, ...(action === 'start' ? { sentAt: now } : {}), ...(action === 'retry_failed' ? { finishedAt: null } : {}) })
      .where(and(eq(emailCampaigns.id, campaignId), inArray(emailCampaigns.status, rule.from)))
      .returning()
    if (!campaign) throw new CampaignStateError(`This campaign cannot ${action.replace('_', ' ')} now.`)

    if (action === 'start') {
      const audience = await selectAudience(campaign.audience, now)
      // In chunks, to stay under the database's limit on values in one statement.
      for (let i = 0; i < audience.length; i += 1000) {
        await tx
          .insert(emailCampaignRecipients)
          .values(audience.slice(i, i + 1000).map((person) => ({ campaignId, userId: person.id, email: person.email })))
          .onConflictDoNothing()
      }
      await tx.update(emailCampaigns).set({ recipientCount: audience.length }).where(eq(emailCampaigns.id, campaignId))
      campaign.recipientCount = audience.length
    }
    if (action === 'retry_failed') {
      await tx
        .update(emailCampaignRecipients)
        .set({ status: 'pending', error: null })
        .where(and(eq(emailCampaignRecipients.campaignId, campaignId), eq(emailCampaignRecipients.status, 'failed')))
    }
    if (action === 'cancel') {
      await tx
        .update(emailCampaignRecipients)
        .set({ status: 'skipped', error: 'Campaign cancelled' })
        .where(and(eq(emailCampaignRecipients.campaignId, campaignId), eq(emailCampaignRecipients.status, 'pending')))
    }
    return campaign
  })
}

// ---- Sending -----------------------------------------------------------------------------------

/** Recounts from the recipient rows, so the numbers shown are what actually happened. */
async function refreshCounts(campaignId: string, now: Date) {
  const rows = await db
    .select({ status: emailCampaignRecipients.status, count: sql<number>`count(*)::int` })
    .from(emailCampaignRecipients)
    .where(eq(emailCampaignRecipients.campaignId, campaignId))
    .groupBy(emailCampaignRecipients.status)
  const n = (status: string) => rows.find((row) => row.status === status)?.count ?? 0
  const counts = { sentCount: n('sent'), failedCount: n('failed'), skippedCount: n('skipped') }
  const open = n('pending') + n('sending')

  const [campaign] = await db
    .update(emailCampaigns)
    .set({ ...counts, updatedAt: now })
    .where(eq(emailCampaigns.id, campaignId))
    .returning()
  if (!campaign || open > 0 || campaign.status !== 'sending') return campaign

  const status: CampaignStatus = counts.failedCount === 0 ? 'sent' : counts.sentCount > 0 ? 'partly_sent' : 'failed'
  const [finished] = await db
    .update(emailCampaigns)
    .set({ status, finishedAt: now })
    .where(and(eq(emailCampaigns.id, campaignId), eq(emailCampaigns.status, 'sending')))
    .returning()
  return finished ?? campaign
}

/**
 * Sends the next few emails of a campaign that is sending. Rows are claimed with SKIP LOCKED, so
 * the admin page and the daily job can run at the same time without sending to anyone twice.
 */
export async function sendNextBatch(
  campaignId: string,
  options: { now?: Date; batchSize?: number; gapMs?: number; send?: Sender } = {}
): Promise<Campaign | undefined> {
  const now = options.now ?? new Date()
  const send = options.send ?? sendEmail
  const gapMs = options.gapMs ?? SEND_GAP_MS

  const [campaign] = await db.select().from(emailCampaigns).where(eq(emailCampaigns.id, campaignId)).limit(1)
  if (!campaign || campaign.status !== 'sending') return campaign

  // Rows claimed by a send that never finished go back in the queue.
  await db
    .update(emailCampaignRecipients)
    .set({ status: 'pending', claimedAt: null })
    .where(
      and(
        eq(emailCampaignRecipients.campaignId, campaignId),
        eq(emailCampaignRecipients.status, 'sending'),
        lt(emailCampaignRecipients.claimedAt, new Date(now.getTime() - STALE_CLAIM_MS))
      )
    )

  const claimed = await db.execute<{ id: string; user_id: string; email: string }>(sql`
    update ${emailCampaignRecipients} set status = 'sending', claimed_at = ${now}, attempts = attempts + 1
    where id in (
      select id from ${emailCampaignRecipients}
      where campaign_id = ${campaignId} and status = 'pending'
      order by created_at, id
      limit ${options.batchSize ?? BATCH_SIZE}
      for update skip locked
    )
    returning id, user_id, email`)
  const batch = Array.isArray(claimed) ? claimed : ((claimed as { rows?: unknown[] }).rows ?? [])

  for (const [index, row] of (batch as Array<{ id: string; user_id: string; email: string }>).entries()) {
    // Stop between emails if an admin paused or cancelled meanwhile; the rest go back in the queue.
    const [current] = await db.select({ status: emailCampaigns.status }).from(emailCampaigns).where(eq(emailCampaigns.id, campaignId))
    if (current?.status !== 'sending') {
      await db
        .update(emailCampaignRecipients)
        .set({ status: current?.status === 'cancelled' ? 'skipped' : 'pending', claimedAt: null, ...(current?.status === 'cancelled' ? { error: 'Campaign cancelled' } : {}) })
        .where(and(eq(emailCampaignRecipients.campaignId, campaignId), eq(emailCampaignRecipients.status, 'sending'), lte(emailCampaignRecipients.claimedAt, now)))
      break
    }

    const [person] = await db
      .select({ id: users.id })
      .from(users)
      .leftJoin(notificationPreferences, eq(notificationPreferences.userId, users.id))
      .where(and(eq(users.id, row.user_id), reachable))
      .limit(1)
    if (!person) {
      await db.update(emailCampaignRecipients).set({ status: 'skipped', error: 'Turned off news emails or no longer active' }).where(eq(emailCampaignRecipients.id, row.id))
      continue
    }

    if (index > 0 && gapMs > 0) await new Promise((resolve) => setTimeout(resolve, gapMs))
    const link = unsubscribeUrl(row.user_id)
    const { html, text } = getCampaignEmail({ subject: campaign.subject, content: campaign.content, unsubscribeUrl: link, settingsUrl: `${appUrl()}/settings` })
    let ok = false
    try {
      ok = await send({
        to: row.email,
        subject: campaign.subject,
        html,
        text,
        idempotencyKey: `campaign-${row.id}`,
        headers: { 'List-Unsubscribe': `<${oneClickUnsubscribeUrl(row.user_id)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      })
    } catch {
      ok = false
    }
    await db
      .update(emailCampaignRecipients)
      .set(ok ? { status: 'sent', sentAt: new Date(), error: null } : { status: 'failed', error: 'The email service did not accept this message' })
      .where(eq(emailCampaignRecipients.id, row.id))
    if (!ok) {
      await db.update(emailCampaigns).set({ lastError: 'Some emails were not accepted by the email service. Retry them when it is working.' }).where(eq(emailCampaigns.id, campaignId))
    }
  }

  return refreshCounts(campaignId, new Date())
}

/** Campaigns still sending, for the daily job that carries on what the admin page left. */
export async function campaignsToContinue() {
  return db.select({ id: emailCampaigns.id }).from(emailCampaigns).where(eq(emailCampaigns.status, 'sending'))
}

/** One copy to the admin, marked as a test. It is not recorded against the campaign. */
export async function sendTestEmail(campaign: Pick<Campaign, 'subject' | 'content'>, admin: { id: string; email: string }, send: Sender = sendEmail) {
  const link = unsubscribeUrl(admin.id)
  const { html, text } = getCampaignEmail({ subject: campaign.subject, content: campaign.content, unsubscribeUrl: link, settingsUrl: `${appUrl()}/settings` })
  return send({ to: admin.email, subject: `[Test] ${campaign.subject}`, html, text })
}

/** How many people a draft would reach today. */
export async function audienceSize(audience: CampaignAudience) {
  return (await selectAudience(audience)).length
}

