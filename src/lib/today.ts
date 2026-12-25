import 'server-only'

import { and, eq, gte, sql } from 'drizzle-orm'
import { db } from '@/db'
import { painEntries, workoutPlans, workoutSessions } from '@/db/schema'
import { readPainCheckins } from '@/lib/recovery/assess'
import type { WeeklyPlan, WorkoutDay } from '@/lib/planner/types'
import { RESUME_WITHIN_MS, getOpenWorkout, isCompletedSession } from '@/lib/workout-sessions'

function normalizePlanData(input: unknown): WeeklyPlan | null {
  if (!input || typeof input !== 'object') return null
  const maybe = input as any

  // Canonical: { weeks: [{ weekNumber, days: [...] }] }
  if (Array.isArray(maybe.weeks) && maybe.weeks[0]?.weekNumber !== undefined) {
    return maybe as WeeklyPlan
  }

  // Legacy: { weeks: [{ week, days: [...] }] }
  if (Array.isArray(maybe.weeks) && maybe.weeks[0]?.week !== undefined) {
    return {
      weeks: maybe.weeks.map((w: any) => ({
        weekNumber: w.week,
        days: Array.isArray(w.days)
          ? w.days.map((d: any, idx: number) => ({
              dayNumber: idx + 1,
              dayName: d.day || `Day ${idx + 1}`,
              focusMuscles: d.focusMuscle ? [d.focusMuscle] : [],
              exercises: Array.isArray(d.exercises)
                ? d.exercises.map((ex: any) => ({
                    exerciseId: ex.exerciseId,
                    exerciseName: ex.exerciseName,
                    sets: ex.sets,
                    reps: ex.reps,
                    restSeconds: 90,
                  }))
                : [],
            }))
          : [],
      })),
    }
  }

  return null
}

function flattenDays(plan: WeeklyPlan): Array<{ weekNumber: number; day: WorkoutDay }> {
  return plan.weeks
    .slice()
    .sort((a, b) => a.weekNumber - b.weekNumber)
    .flatMap((w) =>
      w.days
        .slice()
        .sort((a, b) => a.dayNumber - b.dayNumber)
        .map((day) => ({ weekNumber: w.weekNumber, day }))
    )
}

/**
 * What Today shows: an open workout, and the next day of the active plan. The body of GET /api/today,
 * and what the Today page renders with (PERF-04).
 */
/**
 * Advice to get checked or rest, from the last week's pain check-ins: a warning sign, or strong
 * pain. Shown above the plan, so Today never suggests training past it without a word.
 */
async function careAdviceFor(userId: string): Promise<string | null> {
  const now = new Date()
  const pain = await db
    .select({ recordedAt: painEntries.recordedAt, joints: painEntries.joints, redFlags: painEntries.redFlags })
    .from(painEntries)
    .where(and(eq(painEntries.userId, userId), gte(painEntries.recordedAt, new Date(now.getTime() - 7 * 86_400_000))))
  return readPainCheckins(pain, now).careAdvice
}

export async function todayFor(userId: string) {
  // A workout opened and not yet finished or discarded, shown first on Today.
  // Independent reads, in parallel: each is a round trip to the database.
  const [openWorkout, careAdvice, activePlan] = await Promise.all([
    getOpenWorkout(userId),
    careAdviceFor(userId),
    db.query.workoutPlans.findFirst({
      where: and(eq(workoutPlans.userId, userId), eq(workoutPlans.isActive, true)),
    }),
  ])

  if (!activePlan) {
    return {
      hasActivePlan: false,
      openWorkout,
      careAdvice,
    }
  }

  const planData = normalizePlanData(activePlan.planData)
  const days = planData ? flattenDays(planData) : []

  if (!planData || days.length === 0) {
    return {
      hasActivePlan: true,
      plan: {
        id: activePlan.id,
        name: activePlan.name,
        description: activePlan.description,
        durationWeeks: activePlan.durationWeeks,
      },
      error: 'Active plan is missing structured workout days',
      openWorkout,
      careAdvice,
    }
  }

  const completedCount = await db
    .select({ count: sql<number>`count(*)` })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.planId, activePlan.id), isCompletedSession))
    .then((rows) => Number(rows[0]?.count || 0))

  const dayIndex = completedCount % days.length
  const next = days[dayIndex]
  if (openWorkout) {
    openWorkout.resumesNext =
      openWorkout.planId === activePlan.id &&
      openWorkout.dayName === next.day.dayName &&
      Date.parse(openWorkout.startedAt) > Date.now() - RESUME_WITHIN_MS
  }

  return {
    hasActivePlan: true,
    plan: {
      id: activePlan.id,
      name: activePlan.name,
      description: activePlan.description,
      durationWeeks: activePlan.durationWeeks,
    },
    nextWorkout: {
      weekNumber: next.weekNumber,
      dayNumber: next.day.dayNumber,
      dayName: next.day.dayName,
      focusMuscles: next.day.focusMuscles,
      exercises: next.day.exercises,
      dayIndex,
      totalDays: days.length,
      completedSessionsForPlan: completedCount,
    },
    openWorkout,
    careAdvice,
  }
}
