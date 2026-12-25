import 'server-only'
import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm'
import { db } from '@/db'
import { achievementBadges, userAchievements, weeklyCheckins, workoutSessions, workoutSets } from '@/db/schema'
import { isCompletedSession } from '@/lib/workout-sessions'
import { userToday } from '@/lib/metrics/user-time'
import { ACHIEVEMENT_RULES, evaluate } from './rules'

/**
 * Achievements (WRK-04): one rule set, one badge row per rule (by slug), earned once.
 * awardAchievements() is called when a workout or check-in is finished and whenever the list is
 * opened, so badges already deserved before this code existed are awarded too (backfill).
 */

/** Makes sure each rule has its badge row, keyed by slug; names and descriptions follow the code. */
export async function syncBadges(): Promise<Map<string, string>> {
  for (const rule of ACHIEVEMENT_RULES) {
    await db
      .insert(achievementBadges)
      .values({ slug: rule.slug, name: rule.name, description: rule.description, icon: rule.icon, criteria: { type: 'milestone', value: rule.target } })
      .onConflictDoUpdate({
        target: achievementBadges.slug,
        set: { name: rule.name, description: rule.description, icon: rule.icon, criteria: { type: 'milestone', value: rule.target } },
      })
  }
  const rows = await db
    .select({ id: achievementBadges.id, slug: achievementBadges.slug })
    .from(achievementBadges)
    .where(inArray(achievementBadges.slug, ACHIEVEMENT_RULES.map((r) => r.slug)))
  return new Map(rows.map((r) => [r.slug!, r.id]))
}

async function loadStats(userId: string) {
  const { tz, today } = await userToday(userId)
  const sessions = await db
    .select({ completedAt: workoutSessions.completedAt })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), isCompletedSession, isNotNull(workoutSessions.completedAt)))
    .orderBy(asc(workoutSessions.completedAt))
  const sets = await db
    .select({ sessionId: workoutSets.sessionId, exerciseId: workoutSets.exerciseId, weight: workoutSets.weight, reps: workoutSets.completedReps, performedAt: workoutSets.performedAt })
    .from(workoutSets)
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
    .where(and(eq(workoutSets.userId, userId), eq(workoutSets.isWarmup, false), isCompletedSession))
    .orderBy(asc(workoutSets.performedAt))
  const checkins = await db.select({ id: weeklyCheckins.id }).from(weeklyCheckins).where(eq(weeklyCheckins.userId, userId))
  return {
    completedAt: sessions.map((s) => s.completedAt!),
    sets: sets.map((s) => ({ ...s, performedAt: s.performedAt ?? new Date(0) })),
    checkins: checkins.length,
    tz,
    today,
  }
}

export interface AchievementView {
  id: string
  slug: string
  name: string
  description: string
  icon: string
  target: number
  value: number
  progress: number
  isEarned: boolean
  earnedAt: string | null
}

/** Awards every badge the person now meets, and returns the full list with progress. */
export async function awardAchievements(userId: string): Promise<{ achievements: AchievementView[]; newlyEarned: AchievementView[] }> {
  const badgeIds = await syncBadges()
  const results = evaluate(await loadStats(userId))

  const toAward = results.filter((r) => r.met).map((r) => ({ userId, badgeId: badgeIds.get(r.rule.slug)! }))
  const inserted = toAward.length
    ? await db.insert(userAchievements).values(toAward).onConflictDoNothing().returning({ badgeId: userAchievements.badgeId })
    : []
  const newIds = new Set(inserted.map((r) => r.badgeId))

  const earned = await db
    .select({ badgeId: userAchievements.badgeId, earnedAt: userAchievements.earnedAt })
    .from(userAchievements)
    .where(and(eq(userAchievements.userId, userId), inArray(userAchievements.badgeId, Array.from(badgeIds.values()))))
  const earnedAt = new Map(earned.map((e) => [e.badgeId, e.earnedAt]))

  const achievements = results.map(({ rule, value, progress }) => {
    const id = badgeIds.get(rule.slug)!
    const at = earnedAt.get(id)
    // Once earned, a badge stays earned even if a later measure would be lower.
    return {
      id,
      slug: rule.slug,
      name: rule.name,
      description: rule.description,
      icon: rule.icon,
      target: rule.target,
      value,
      progress: at ? 100 : progress,
      isEarned: Boolean(at),
      earnedAt: at ? at.toISOString() : null,
    }
  })
  return { achievements, newlyEarned: achievements.filter((a) => newIds.has(a.id)) }
}
