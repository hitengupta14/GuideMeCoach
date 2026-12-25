import { NextRequest, NextResponse } from 'next/server'
import { and, eq, ne } from 'drizzle-orm'
import { db } from '@/db'
import { users } from '@/db/schema'
import { verifySession } from '@/lib/auth-helpers'
import { isValidTimeZone } from '@/lib/metrics/training'

/**
 * POST /api/user/timezone { timezone: 'Asia/Kolkata' }
 * The web and phone apps send the device's zone, so days, streaks and reminder hours follow the
 * person (WRK-05). Unknown zones are refused rather than stored.
 */
export async function POST(request: NextRequest) {
  const userId = await verifySession(request)
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await request.json().catch(() => null)
  const timezone = body?.timezone
  if (!isValidTimeZone(timezone)) {
    return NextResponse.json({ error: 'Send timezone as an IANA name, like Asia/Kolkata' }, { status: 400 })
  }
  const updated = await db
    .update(users)
    .set({ timezone, updatedAt: new Date() })
    .where(and(eq(users.id, userId), ne(users.timezone, timezone)))
    .returning({ id: users.id })
  return NextResponse.json({ timezone, changed: updated.length > 0 })
}
