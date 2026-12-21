import { eq } from 'drizzle-orm'
import { workoutSessions } from '@/db/schema'

/**
 * Only finished sessions count towards streaks, progress, plan position and totals (WRK-02).
 * Date filters on completed_at already skip unfinished sessions (their completed_at is null);
 * use this where a query has no such filter.
 */
export const isCompletedSession = eq(workoutSessions.status, 'completed')
