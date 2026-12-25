import 'server-only'

import { cookies } from 'next/headers'
import { eq } from 'drizzle-orm'
import { jwtVerify } from 'jose'
import { db } from '@/db'
import { users } from '@/db/schema'
import { getJwtSecretKey } from '@/lib/jwt'
import { getPremiumStatus } from '@/lib/entitlements'
import { getPremiumAccessInfo } from '@/lib/subscription-status'

/** What the web app knows about the signed-in person: the body of GET /api/auth/session. */
const SESSION_USER_COLUMNS = {
  id: users.id,
  email: users.email,
  name: users.name,
  height: users.height,
  weight: users.weight,
  age: users.age,
  gender: users.gender,
  experienceLevel: users.experienceLevel,
  goals: users.goals,
  medicalConditions: users.medicalConditions,
  availableEquipment: users.availableEquipment,
  timeAvailability: users.timeAvailability,
  preferredLocation: users.preferredLocation,
  weakAreas: users.weakAreas,
  painAreas: users.painAreas,
  currentWeight: users.currentWeight,
  targetWeight: users.targetWeight,
  emailVerified: users.emailVerified,
  isAdmin: users.isAdmin,
  adminRole: users.adminRole,
  status: users.status,
}

function selectSessionUser(userId: string) {
  return db.select(SESSION_USER_COLUMNS).from(users).where(eq(users.id, userId)).limit(1)
}
type Row = Awaited<ReturnType<typeof selectSessionUser>>[number]
export type SessionUserRecord = Row & { isPremium: boolean; subscriptionEndsAt: Date | null }

/** The account row for a session, or 'missing' / 'inactive' when it must not be signed in. */
export async function loadSessionUser(
  userId: string,
  known?: ReturnType<typeof getPremiumStatus>,
): Promise<SessionUserRecord | 'missing' | 'inactive'> {
  const [[user], premium] = await Promise.all([
    selectSessionUser(userId),
    known ?? getPremiumStatus(userId),
  ])
  if (!user) return 'missing'
  if (user.status && user.status !== 'active') return 'inactive'
  return { ...user, isPremium: premium.isPremium, subscriptionEndsAt: premium.subscriptionEndsAt }
}

/** The person the session cookie names, when its access token verifies; the account is not checked. */
export async function sessionUserId(): Promise<string | null> {
  const token = (await cookies()).get('session')?.value
  if (!token) return null
  const verified = await jwtVerify(token, getJwtSecretKey()).catch(() => null)
  const userId = verified?.payload?.userId
  return typeof userId === 'string' ? userId : null
}

export type InitialQuery = [queryKey: readonly unknown[], data: unknown]

/**
 * What the first page load can already know, as React Query cache entries, so the header, section
 * tabs and Premium gates render with the page instead of after browser round trips (PERF-04):
 * ['session'] for useSession and ['subscription-status', 'cookie'] for useSubscriptionStatus.
 *
 *   no session cookies at all       both entries are null: signed out
 *   a valid token, active account   the person, and their Premium status
 *   anything else                   no entries (expired token with a refresh token, inactive or
 *                                   missing account): the browser asks /api/auth/session as
 *                                   before, which rotates or clears the cookies
 *
 * Values are plain JSON, the same shape the browser would have fetched.
 */
export async function initialQueries(): Promise<InitialQuery[]> {
  try {
    const store = await cookies()
    if (!store.get('session')?.value && !store.get('refresh_token')?.value) {
      return [[['session'], null], [['subscription-status', 'cookie'], null]]
    }
    const userId = await sessionUserId()
    if (!userId) return []
    // Premium status is read once and shared by both entries, in parallel with the account.
    const premium = getPremiumStatus(userId)
    const [user, access] = await Promise.all([
      loadSessionUser(userId, premium),
      premium.then((known) => getPremiumAccessInfo(userId, known)),
    ])
    if (typeof user === 'string') return []
    return JSON.parse(JSON.stringify([[['session'], user], [['subscription-status', 'cookie'], access]]))
  } catch {
    return []
  }
}
