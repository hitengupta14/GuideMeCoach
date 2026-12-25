/**
 * The standard (non-AI) plan: built in code from the approved exercise library, the person's
 * safety filter, equipment, location, level, goal and session length (AI-03). Used for the
 * 12-week plan and as the AI planner's fallback, so a failed AI call never leaves someone
 * without a plan or hands them another person's (AI-05).
 */
import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { exercises } from '@/db/schema'
import { filterExercisesForUser } from './filters'
import { assertPlanIsUsable, generateWeeklyPlan, PlanBuildError, progressWeeks } from './generator'
import { applyHardConstraints } from './constraints'
import { sanitizePlanExercises } from './whitelist'
import type { UserPreferences, WeeklyPlan } from './types'

export { PlanBuildError }

export async function buildStandardPlan(preferences: UserPreferences, durationWeeks: number): Promise<WeeklyPlan> {
  const [approved, links, groups] = await Promise.all([
    db.query.exercises.findMany({ where: eq(exercises.reviewStatus, 'approved') }),
    db.query.exerciseMuscles.findMany(),
    db.query.muscleGroups.findMany(),
  ])
  const groupName = new Map(groups.map((g) => [g.id, g.name]))

  const catalog = approved.map((ex) => ({
    ...ex,
    equipment: (ex.equipment || []) as string[],
    movementPattern: (ex.movementPattern || []) as string[],
    medicalFlags: (ex.medicalFlags || { notRecommendedFor: [], safeFor: [] }) as { notRecommendedFor: string[]; safeFor: string[] },
    benefits: ex.benefits as Record<string, boolean> | null,
  }))
  const exerciseMuscles = links.map((em) => ({
    exerciseId: em.exerciseId,
    muscleGroupId: em.muscleGroupId,
    role: em.role as 'primary' | 'secondary' | 'stabilizer',
    muscleName: groupName.get(em.muscleGroupId) || '',
  }))

  const { filtered } = filterExercisesForUser(catalog, preferences, exerciseMuscles, { limit: Number.POSITIVE_INFINITY })
  if (filtered.length === 0) {
    throw new PlanBuildError('No exercises in the library match this equipment, location and level.')
  }

  let week = generateWeeklyPlan(filtered, exerciseMuscles, preferences)
  week = sanitizePlanExercises(week, new Set(filtered.map((e) => e.id)))
  week = applyHardConstraints(week, preferences)
  assertPlanIsUsable(week)

  return { weeks: progressWeeks(week.weeks[0].days, durationWeeks) }
}
