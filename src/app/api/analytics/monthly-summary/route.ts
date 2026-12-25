import { db } from '@/db'
import { workoutSessions, workoutSets } from '@/db/schema'
import { and, eq, gte } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { verifySession } from '@/lib/auth-helpers'
import { isCompletedSession } from '@/lib/workout-sessions'
import { addDays, zonedTime } from '@/lib/metrics/training'
import { userToday } from '@/lib/metrics/user-time'

export const dynamic = 'force-dynamic'

function clampNumber(n: number): number {
  if (!Number.isFinite(n)) return 0
  return n
}

function withDeltas(current: number, previous: number) {
  const delta = current - previous
  const pct = previous !== 0 ? Math.round((delta / previous) * 1000) / 10 : null
  return { current, previous, delta, pct }
}

export async function GET(req: NextRequest) {
  try {
    const userId = await verifySession(req)

    if (!userId) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // The last 30 days and the 30 before, from midnight in the person's own zone (WRK-05).
    const now = new Date()
    const { tz, today } = await userToday(userId, now)
    const currentStart = zonedTime(addDays(today, -30), 0, tz)
    const previousStart = zonedTime(addDays(today, -60), 0, tz)

    const sessions = await db
      .select({
        duration: workoutSessions.duration,
        completedAt: workoutSessions.completedAt,
      })
      .from(workoutSessions)
      .where(and(eq(workoutSessions.userId, userId), isCompletedSession, gte(workoutSessions.completedAt, previousStart)))

    let currentWorkouts = 0
    let previousWorkouts = 0
    let currentDurationTotal = 0
    let previousDurationTotal = 0

    for (const s of sessions) {
      // The query only returns finished sessions (it filters on completed_at), so the time is set.
      const t = new Date(s.completedAt!)
      if (t >= currentStart) {
        currentWorkouts += 1
        currentDurationTotal += clampNumber(Number(s.duration))
      } else if (t >= previousStart) {
        previousWorkouts += 1
        previousDurationTotal += clampNumber(Number(s.duration))
      }
    }

    const sets = await db
      .select({
        reps: workoutSets.completedReps,
        weight: workoutSets.weight,
        performedAt: workoutSets.performedAt,
      })
      .from(workoutSets)
      .where(
        and(
          eq(workoutSets.userId, userId),
          eq(workoutSets.isWarmup, false),
          gte(workoutSets.performedAt, previousStart)
        )
      )

    let currentVolume = 0
    let previousVolume = 0

    for (const row of sets) {
      const t = row.performedAt ? new Date(row.performedAt) : null
      if (!t) continue
      const reps = clampNumber(Number(row.reps))
      const weight = clampNumber(Number(row.weight))
      if (reps <= 0 || weight <= 0) continue
      const v = reps * weight
      if (t >= currentStart) currentVolume += v
      else if (t >= previousStart) previousVolume += v
    }

    const currentAvgDuration =
      currentWorkouts > 0 ? Math.round(currentDurationTotal / currentWorkouts) : 0
    const previousAvgDuration =
      previousWorkouts > 0 ? Math.round(previousDurationTotal / previousWorkouts) : 0

    return Response.json({
      periodDays: 30,
      workouts: withDeltas(currentWorkouts, previousWorkouts),
      volume: withDeltas(Math.round(currentVolume), Math.round(previousVolume)),
      avgDurationMins: withDeltas(currentAvgDuration, previousAvgDuration),
      generatedAt: new Date().toISOString(),
    })
  } catch (error) {
    console.error('Monthly summary error:', error)
    return Response.json({ error: 'Failed to load monthly summary' }, { status: 500 })
  }
}

