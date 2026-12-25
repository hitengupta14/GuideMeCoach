import 'server-only'

import { and, gte, sql } from 'drizzle-orm'
import { db } from '@/db'
import { aiUsageLogs, exercises, users, workoutSessions } from '@/db/schema'
import { isCompletedSession } from '@/lib/workout-sessions'
import { activePremiumCounts } from '@/lib/revenue'

/**
 * The admin dashboard numbers, used by the page and by /api/admin/dashboard/stats (they were two
 * copies). Activity counts finished workouts only; Premium counts paid passes from entitlements,
 * with free grants shown apart (ADM-03).
 */
export async function getDashboardStats(now: Date = new Date()) {
  const day = 86_400_000
  const thirtyDaysAgo = new Date(now.getTime() - 30 * day)
  const sevenDaysAgo = new Date(now.getTime() - 7 * day)
  const last24h = new Date(now.getTime() - day)
  const count = sql<number>`count(*)::int`

  const [totalUsers, activeUsers, newUsersThisWeek, totalWorkouts, workoutsThisWeek, totalExercises, aiRequestsToday, premium] =
    await Promise.all([
      db.select({ count }).from(users),
      db
        .select({ count: sql<number>`count(distinct ${workoutSessions.userId})::int` })
        .from(workoutSessions)
        .where(and(isCompletedSession, gte(workoutSessions.completedAt, thirtyDaysAgo))),
      db.select({ count }).from(users).where(gte(users.createdAt, sevenDaysAgo)),
      db.select({ count }).from(workoutSessions).where(isCompletedSession),
      db.select({ count }).from(workoutSessions).where(and(isCompletedSession, gte(workoutSessions.completedAt, sevenDaysAgo))),
      db.select({ count }).from(exercises),
      db.select({ count }).from(aiUsageLogs).where(gte(aiUsageLogs.createdAt, last24h)),
      activePremiumCounts(now),
    ])

  return {
    totalUsers: totalUsers[0]?.count ?? 0,
    activeUsers: activeUsers[0]?.count ?? 0,
    premiumUsers: premium.paidActive,
    grantedPremiumUsers: premium.grantedActive,
    newUsersThisWeek: newUsersThisWeek[0]?.count ?? 0,
    totalWorkouts: totalWorkouts[0]?.count ?? 0,
    workoutsThisWeek: workoutsThisWeek[0]?.count ?? 0,
    totalExercises: totalExercises[0]?.count ?? 0,
    aiRequestsToday: aiRequestsToday[0]?.count ?? 0,
  }
}

export type DashboardStatsData = Awaited<ReturnType<typeof getDashboardStats>>
