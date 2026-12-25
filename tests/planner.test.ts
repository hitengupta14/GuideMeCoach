// The standard (non-AI) plan generator, run on the real seeded exercise library (AI-03).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { allSeedExercises } from '@/db/seed-data'
import { filterExercisesForUser } from '@/lib/planner/filters'
import { applyHardConstraints } from '@/lib/planner/constraints'
import { EXPERIENCE_LEVEL_CONFIG } from '@/lib/planner/config'
import {
  assertPlanIsUsable,
  chooseSplit,
  generateWeeklyPlan,
  MIN_EXERCISES_PER_DAY,
  PlanBuildError,
  progressWeeks,
} from '@/lib/planner/generator'
import type { UserPreferences } from '@/lib/planner/types'

// The library as the database holds it: one id per exercise, links by muscle group name.
const catalog = allSeedExercises.map((e: any, i: number) => ({
  ...e,
  id: `ex-${i}`,
  equipment: e.equipment as string[],
  movementPattern: (e.movementPattern || []) as string[],
  medicalFlags: e.medicalFlags || { notRecommendedFor: [], safeFor: [] },
}))
const links = allSeedExercises.flatMap((e: any, i: number) =>
  ((e.muscleGroups || []) as Array<{ muscleGroup: string; role: string }>).map((m) => ({
    exerciseId: `ex-${i}`,
    muscleGroupId: m.muscleGroup,
    role: m.role as 'primary' | 'secondary' | 'stabilizer',
    muscleName: m.muscleGroup,
  }))
)

const ALL_EQUIPMENT = ['none', 'dumbbell', 'barbell', 'resistance_band', 'machine', 'cable', 'kettlebell', 'pull_up_bar', 'bench']

function prefs(overrides: Partial<UserPreferences>): UserPreferences {
  return {
    height: 170,
    weight: 70,
    age: 30,
    gender: 'other',
    experienceLevel: 'beginner',
    goals: ['muscle_gain'],
    medicalConditions: [],
    availableEquipment: ALL_EQUIPMENT,
    timeAvailability: 60,
    daysPerWeek: 3,
    preferredLocation: 'gym',
    weakAreas: [],
    painAreas: [],
    ...overrides,
  }
}

function build(p: UserPreferences) {
  const { filtered } = filterExercisesForUser(catalog as any, p, links, { limit: Number.POSITIVE_INFINITY })
  const plan = applyHardConstraints(generateWeeklyPlan(filtered as any, links, p), p)
  return { plan, eligible: new Map(filtered.map((e: any) => [e.id, e])) }
}

test('every level, schedule and goal gets full, distinct, eligible training days at a gym', () => {
  for (const experienceLevel of ['beginner', 'intermediate', 'advanced'] as const) {
    for (const daysPerWeek of [2, 3, 4, 5, 6]) {
      for (const goal of ['muscle_gain', 'fat_loss', 'strength', 'general_fitness']) {
        const p = prefs({ experienceLevel, daysPerWeek, goals: [goal] })
        const { plan, eligible } = build(p)
        const label = `${experienceLevel}, ${daysPerWeek} days, ${goal}`
        assert.doesNotThrow(() => assertPlanIsUsable(plan), label)

        const days = plan.weeks[0].days
        assert.equal(days.length, chooseSplit(p).days.length, label)
        assert.equal(days.length, experienceLevel === 'beginner' ? Math.min(daysPerWeek, 4) : Math.min(daysPerWeek, 5), label)
        for (const day of days) {
          assert.ok(day.exercises.length >= MIN_EXERCISES_PER_DAY, `${label}: ${day.dayName} has ${day.exercises.length}`)
          assert.ok(day.exercises.length <= 6, label)
          const ids = day.exercises.map((e) => e.exerciseId)
          assert.equal(new Set(ids).size, ids.length, `${label}: an exercise repeats within ${day.dayName}`)
          for (const ex of day.exercises) {
            const source: any = eligible.get(ex.exerciseId)
            assert.ok(source, `${label}: ${ex.exerciseName} was not eligible`)
            assert.ok(EXPERIENCE_LEVEL_CONFIG[experienceLevel].difficulty.includes(source.difficulty), label)
            assert.ok(ex.sets >= 1 && /^\d+-\d+$/.test(ex.reps), label)
          }
        }
        // Different days of the week train different things, not one list copied.
        const firsts = days.map((d) => d.exercises[0].exerciseId)
        if (days.length > 1) assert.ok(new Set(firsts).size > 1, `${label}: every day starts the same`)
      }
    }
  }
})

test('equipment, location and session length are respected, or the plan is refused, never empty', () => {
  const cases: Array<Partial<UserPreferences>> = [
    { preferredLocation: 'home', availableEquipment: ['none'] },
    { preferredLocation: 'home', availableEquipment: ['dumbbell'] },
    { preferredLocation: 'both', availableEquipment: ['resistance_band'] },
    { preferredLocation: 'gym', availableEquipment: ['machine', 'cable'] },
    { timeAvailability: 30 },
    { timeAvailability: 15 },
  ]
  for (const overrides of cases) {
    const p = prefs(overrides)
    const { plan, eligible } = build(p)
    try {
      assertPlanIsUsable(plan)
    } catch (error) {
      assert.ok(error instanceof PlanBuildError, JSON.stringify(overrides))
      continue
    }
    for (const day of plan.weeks[0].days) {
      for (const ex of day.exercises) {
        const source: any = eligible.get(ex.exerciseId)
        assert.ok(source.equipment.includes('none') || source.equipment.some((e: string) => p.availableEquipment.includes(e)))
        assert.ok(p.preferredLocation === 'both' || source.location === 'both' || source.location === p.preferredLocation)
      }
    }
  }
  // Bodyweight at home is the most common free setup: it must work.
  assert.doesNotThrow(() => assertPlanIsUsable(build(prefs({ preferredLocation: 'home', availableEquipment: ['none'] })).plan))
})

test('twelve weeks progress in code and end with a lighter deload', () => {
  const { plan } = build(prefs({ daysPerWeek: 3 }))
  const weeks = progressWeeks(plan.weeks[0].days, 12)
  assert.equal(weeks.length, 12)
  const first = weeks[0].days[0].exercises[0]
  const block2 = weeks[4].days[0].exercises[0]
  const deload = weeks[11].days[0].exercises[0]
  assert.equal(block2.sets, Math.min(first.sets + 1, 5))
  assert.ok(deload.sets < block2.sets)
  assert.ok(deload.restSeconds > first.restSeconds)
  assert.match(deload.notes!, /^Week 12: Lighter week/)
})
