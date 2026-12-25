/**
 * Cron job: remind people before their Premium pass ends (PAY-07).
 *
 * Passes do not renew, so this email is the only nudge to extend. Two reminders per pass:
 * one when 7 or fewer days are left, and one on the last day. Each reminder is saved in
 * billing_reminders before the email goes out, so running the job twice (or late) never sends
 * the same reminder twice. People who turned off renewal reminders, and access an admin granted
 * for free, get none.
 *
 * Scheduled daily in vercel.json.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { entitlements, notificationPreferences, users } from '@/db/schema'
import { billingReminders } from '@/db/schema-mobile'
import { and, eq, gt, isNotNull, lte, ne } from 'drizzle-orm'
import { sendSubscriptionExpiryEmail } from '@/lib/email'
import { logger } from '@/lib/logger'
import { withApiTelemetry } from '@/lib/api-telemetry'

export const dynamic = 'force-dynamic'

const DAY = 24 * 60 * 60 * 1000

function verifyCronSecret(request: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret) {
    logger.error('CRON_SECRET is not set; rejecting cron request')
    return false
  }
  return request.headers.get('authorization') === `Bearer ${cronSecret}`
}

/** Which reminder is due for a pass ending at `endsAt`, if any. */
function reminderKind(endsAt: Date, now: Date): '7d' | '1d' | null {
  const left = endsAt.getTime() - now.getTime()
  if (left <= 0) return null
  if (left <= DAY) return '1d'
  if (left <= 7 * DAY) return '7d'
  return null
}

async function subscriptionExpiryCron(request: NextRequest) {
  if (!verifyCronSecret(request)) {
    logger.warn('Unauthorized cron job access attempt')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const now = new Date()
    const ending = await db
      .select({
        userId: users.id,
        email: users.email,
        name: users.name,
        endsAt: entitlements.endsAt,
        optedOut: notificationPreferences.renewalReminders,
      })
      .from(entitlements)
      .innerJoin(users, eq(entitlements.userId, users.id))
      .leftJoin(notificationPreferences, eq(notificationPreferences.userId, users.id))
      .where(
        and(
          eq(entitlements.feature, 'premium'),
          ne(entitlements.source, 'admin_grant'),
          isNotNull(entitlements.endsAt),
          gt(entitlements.endsAt, now),
          lte(entitlements.endsAt, new Date(now.getTime() + 7 * DAY)),
          eq(users.status, 'active')
        )
      )

    let sent = 0
    let skipped = 0
    let failed = 0
    for (const row of ending) {
      const kind = reminderKind(row.endsAt!, now)
      // A null preference means the person never changed it; reminders are on by default.
      if (!kind || !row.email || row.optedOut === false) {
        skipped++
        continue
      }
      // Claim the reminder first; if it is already there, it was sent before.
      const claimed = await db
        .insert(billingReminders)
        .values({ userId: row.userId, passEndsAt: row.endsAt!, kind })
        .onConflictDoNothing()
        .returning({ id: billingReminders.id })
      if (claimed.length === 0) {
        skipped++
        continue
      }
      let ok = false
      try {
        ok = await sendSubscriptionExpiryEmail({
          email: row.email,
          name: row.name || 'there',
          daysRemaining: Math.max(1, Math.ceil((row.endsAt!.getTime() - now.getTime()) / DAY)),
          subscriptionEndsAt: row.endsAt!.toISOString(),
        })
      } catch (error) {
        logger.error('Failed to send pass reminder', error as Error, { userId: row.userId, kind })
      }
      if (ok) {
        sent++
      } else {
        // Release the claim so the next run tries again.
        failed++
        await db.delete(billingReminders).where(eq(billingReminders.id, claimed[0].id))
      }
    }

    logger.info('Pass reminders done', { checked: ending.length, sent, skipped, failed })
    return NextResponse.json({ success: true, checked: ending.length, sent, skipped, failed })
  } catch (error) {
    logger.error('Pass reminder cron job failed', error as Error)
    return NextResponse.json({ error: 'Cron job failed' }, { status: 500 })
  }
}

export const GET = withApiTelemetry(subscriptionExpiryCron, { name: 'cron.subscription-expiry', includeUserId: false })
