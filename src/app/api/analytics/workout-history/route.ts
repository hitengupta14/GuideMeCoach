import { db } from '@/db'
import { workoutSessions } from '@/db/schema'
import { eq, desc, and, sql } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { verifySession } from '@/lib/auth-helpers'
import { isCompletedSession } from '@/lib/workout-sessions'
import { pageOffset, pageSize } from '@/lib/pagination'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const userId = await verifySession(req)

    if (!userId) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const params = new URL(req.url).searchParams
    const limit = pageSize(params, 30)
    const offset = pageOffset(params)

    // One query: the exercise count is a subquery over both ways a workout is recorded (logs and
    // sets). This used to run one query per session (PERF-01) and counted logs only.
    const rows = await db
      .select({
        id: workoutSessions.id,
        dayName: workoutSessions.dayName,
        duration: workoutSessions.duration,
        energyLevel: workoutSessions.energyLevel,
        difficulty: workoutSessions.difficulty,
        completedAt: workoutSessions.completedAt,
        notes: workoutSessions.notes,
        exerciseCount: sql<number>`(select count(*)::int from (
          select exercise_id from workout_logs where session_id = "workout_sessions"."id"
          union
          select exercise_id from workout_sets where session_id = "workout_sessions"."id"
        ) as done)`,
      })
      .from(workoutSessions)
      .where(and(eq(workoutSessions.userId, userId), isCompletedSession))
      .orderBy(desc(workoutSessions.completedAt), desc(workoutSessions.id))
      .limit(limit + 1)
      .offset(offset)

    const hasMore = rows.length > limit
    const sessions = hasMore ? rows.slice(0, limit) : rows

    return Response.json({
      sessions,
      // The number on this page (kept for older clients), and whether another page follows.
      total: sessions.length,
      hasMore,
      nextOffset: hasMore ? offset + limit : null,
    })
  } catch (error) {
    console.error('Workout history error:', error)
    return Response.json(
      { error: 'Failed to fetch workout history' },
      { status: 500 }
    )
  }
}
