import 'server-only'
import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { users } from '@/db/schema'
import { dayKey, safeTimeZone } from './training'

/** The person's time zone (WRK-05), falling back to the default for unknown or missing values. */
export async function getUserTimeZone(userId: string): Promise<string> {
  const [row] = await db.select({ timezone: users.timezone }).from(users).where(eq(users.id, userId)).limit(1)
  return safeTimeZone(row?.timezone)
}

/** The person's zone and today's date there. */
export async function userToday(userId: string, now = new Date()) {
  const tz = await getUserTimeZone(userId)
  return { tz, today: dayKey(now, tz) }
}
