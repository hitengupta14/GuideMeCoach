import { db } from '@/db'
import { exerciseMuscles, muscleGroups, workoutSets } from '@/db/schema'
import { and, eq, gte, inArray } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { verifySession } from '@/lib/auth-helpers'
import { addDays, dayKey, setVolume, weekStartKey } from '@/lib/metrics/training'
import { userToday } from '@/lib/metrics/user-time'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const userId = await verifySession(req)

    if (!userId) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const now = new Date()
    const start = new Date(now)
    start.setDate(start.getDate() - 7 * 12 - 1) // a little over 12 weeks; bucketed below

    const setRows = await db
      .select({
        exerciseId: workoutSets.exerciseId,
        reps: workoutSets.completedReps,
        weight: workoutSets.weight,
        performedAt: workoutSets.performedAt,
      })
      .from(workoutSets)
      .where(
        and(
          eq(workoutSets.userId, userId),
          eq(workoutSets.isWarmup, false),
          gte(workoutSets.performedAt, start)
        )
      )

    // Map exerciseId -> muscle groups, only for the exercises in these sets (PERF-01: this used
    // to load every link in the catalogue on each call).
    const exerciseIds = [...new Set(setRows.map((s) => s.exerciseId))]
    const mappings = exerciseIds.length
      ? await db
          .select({
            exerciseId: exerciseMuscles.exerciseId,
            muscle: muscleGroups.displayName,
          })
          .from(exerciseMuscles)
          .innerJoin(muscleGroups, eq(exerciseMuscles.muscleGroupId, muscleGroups.id))
          .where(inArray(exerciseMuscles.exerciseId, exerciseIds))
      : []

    const muscleByExercise = new Map<string, string[]>()
    for (const row of mappings) {
      const list = muscleByExercise.get(row.exerciseId) || []
      list.push(row.muscle)
      muscleByExercise.set(row.exerciseId, list)
    }

    // The last 12 Monday-start weeks including this one, in the person's own days (WRK-05). The
    // buckets used to start 12 weeks back, which left the current week out.
    const { tz, today } = await userToday(userId, now)
    const thisWeek = weekStartKey(today)
    const weekStarts = Array.from({ length: 12 }, (_, i) => addDays(thisWeek, -7 * (11 - i)))

    const indexByWeek = new Map<string, number>()
    weekStarts.forEach((w, idx) => indexByWeek.set(w, idx))

    const series = new Map<string, number[]>()

    for (const s of setRows) {
      if (!s.performedAt) continue
      const volume = setVolume({ weight: s.weight, reps: s.reps })
      if (volume === 0) continue

      const week = weekStartKey(dayKey(new Date(s.performedAt), tz))
      const weekIdx = indexByWeek.get(week)
      if (weekIdx === undefined) continue

      const muscles = muscleByExercise.get(s.exerciseId)
      if (!muscles || muscles.length === 0) continue

      const perMuscle = volume / muscles.length
      for (const muscle of muscles) {
        const arr = series.get(muscle) || Array.from({ length: weekStarts.length }, () => 0)
        arr[weekIdx] += perMuscle
        series.set(muscle, arr)
      }
    }

    const muscles = Array.from(series.keys()).sort()
    const data = muscles.map((m) => ({
      muscle: m,
      weeklyVolume: (series.get(m) || []).map((v) => Math.round(v)),
    }))

    return Response.json({
      weeks: weekStarts,
      muscles,
      data,
    })
  } catch (error) {
    console.error('Volume API error:', error)
    return Response.json({ error: 'Failed to load volume' }, { status: 500 })
  }
}
