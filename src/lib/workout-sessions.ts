import { and, desc, eq, gte, sql } from 'drizzle-orm'
import { db } from '@/db'
import { workoutSessions, workoutSets } from '@/db/schema'

/**
 * Only finished sessions count towards streaks, progress, plan position and totals (WRK-02).
 * Date filters on completed_at already skip unfinished sessions (their completed_at is null);
 * use this where a query has no such filter.
 */
export const isCompletedSession = eq(workoutSessions.status, 'completed')

export type OpenWorkout = {
  id: string
  dayName: string
  startedAt: string
  setsLogged: number
  /** When the last set was logged: the honest end time if the person counts it as done. */
  lastSetAt: string | null
  planId: string | null
  /** True when starting today's plan day carries this workout on (same day, recent enough). */
  resumesNext?: boolean
}

/** How long after starting an unfinished workout opening the same plan day carries it on. */
export const RESUME_WITHIN_MS = 12 * 60 * 60 * 1000

/** The latest workout this week that was opened and neither finished nor discarded. */
export async function getOpenWorkout(userId: string): Promise<OpenWorkout | null> {
  const weekAgo = new Date(Date.now() - 7 * 86_400_000)
  const [open] = await db
    .select({ id: workoutSessions.id, dayName: workoutSessions.dayName, startedAt: workoutSessions.startedAt, planId: workoutSessions.planId })
    .from(workoutSessions)
    .where(
      and(
        eq(workoutSessions.userId, userId),
        eq(workoutSessions.status, 'in_progress'),
        gte(workoutSessions.startedAt, weekAgo)
      )
    )
    .orderBy(desc(workoutSessions.startedAt))
    .limit(1)
  if (!open) return null

  const [sets] = await db
    .select({ count: sql<number>`count(*)`, last: sql<Date | null>`max(${workoutSets.createdAt})` })
    .from(workoutSets)
    .where(eq(workoutSets.sessionId, open.id))

  return {
    id: open.id,
    dayName: open.dayName,
    startedAt: open.startedAt.toISOString(),
    setsLogged: Number(sets?.count || 0),
    lastSetAt: sets?.last ? new Date(sets.last).toISOString() : null,
    planId: open.planId,
  }
}
