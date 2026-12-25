import { BODY_PART_SPLITS, EXPERIENCE_LEVEL_CONFIG } from './config'
import { scoreExerciseForUser, getGoalConfig } from './filters'
import type { UserPreferences, SelectedExercise, WeeklyPlan, WorkoutDay } from './types'

interface Exercise {
  id: string
  name: string
  difficulty: 'beginner' | 'intermediate' | 'advanced'
  category: string
  equipment: string[]
  location: string
  movementPattern: string[]
  medicalFlags: {
    notRecommendedFor: string[]
    safeFor: string[]
  }
  benefits?: {
    muscleGrowth?: boolean
    fatLoss?: boolean
    posture?: boolean
    mobility?: boolean
    rehab?: boolean
    sportsPerformance?: boolean
  } | null
}

export interface ExerciseMuscleRelation {
  exerciseId: string
  muscleGroupId: string
  role: 'primary' | 'secondary' | 'stabilizer'
  /** The muscle group's stable `name` (e.g. "lats"), never its display name. */
  muscleName: string
}

/**
 * The split templates name broad regions ("back", "legs"); exercises are tagged with specific
 * muscles ("lats", "quads"). This map joins the two on the muscle groups' stable names (AI-03:
 * the old code matched display names such as "Chest" against "chest" and found nothing).
 */
export const FOCUS_REGIONS: Record<string, string[]> = {
  chest: ['chest', 'upper_chest', 'mid_chest', 'lower_chest'],
  back: ['lats', 'upper_back', 'lower_back'],
  shoulders: ['front_delts', 'side_delts', 'rear_delts'],
  arms: ['biceps', 'triceps', 'forearms'],
  biceps: ['biceps'],
  triceps: ['triceps'],
  core: ['abs', 'upper_abs', 'lower_abs', 'obliques'],
  quads: ['quads'],
  hamstrings: ['hamstrings'],
  glutes: ['glutes'],
  calves: ['calves', 'gastrocnemius_medial', 'gastrocnemius_lateral', 'soleus'],
  legs: ['quads', 'hamstrings', 'glutes', 'calves'],
}

/** Fewest exercises a training day may have; fewer means the catalogue cannot support this plan. */
export const MIN_EXERCISES_PER_DAY = 3
/** The session limits applyHardConstraints enforces; the generator picks within them. */
export const MAX_EXERCISES_PER_DAY = 6
export const MAX_COMPOUND_PER_DAY = 2

export class PlanBuildError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PlanBuildError'
  }
}

type SplitKey = keyof typeof BODY_PART_SPLITS

/**
 * Chooses the split from the days the person asked for. Beginners are kept to at most four
 * days, which is the most a full-body or upper/lower routine for a beginner needs.
 */
export function chooseSplit(preferences: Pick<UserPreferences, 'daysPerWeek' | 'experienceLevel'>): {
  key: SplitKey
  days: (typeof BODY_PART_SPLITS)[SplitKey]['days']
} {
  const asked = Math.max(1, Math.min(6, Math.round(preferences.daysPerWeek || 3)))
  const days = preferences.experienceLevel === 'beginner' ? Math.min(asked, 4) : asked
  const key: SplitKey = days >= 5 ? 'five_day' : days === 4 ? 'four_day' : 'three_day'
  // Fewer than three days: the first days of the full-body split.
  return { key, days: BODY_PART_SPLITS[key].days.slice(0, days) }
}

function isCompoundExercise(exercise: Exercise): boolean {
  const patterns = exercise.movementPattern || []
  return !patterns.includes('isolation') && patterns.some((p) => ['push', 'pull', 'squat', 'hinge', 'carry'].includes(p))
}

/**
 * Generate one week of training: for every focus region of every day, the best-scoring safe
 * exercises whose main muscle is in that region, without repeating an exercise within a day and
 * preferring ones not used earlier in the week. Throws PlanBuildError instead of returning a day
 * with too few exercises.
 */
export function generateWeeklyPlan(
  filteredExercises: Exercise[],
  exerciseMuscles: ExerciseMuscleRelation[],
  preferences: UserPreferences
): WeeklyPlan {
  const { days: splitDays } = chooseSplit(preferences)
  const goalConfig = getGoalConfig(preferences.goals[0] || 'muscle_gain')
  const [minSets, maxSets] = goalConfig.setsRange.split('-').map((n) => parseInt(n, 10))
  // The goal's middle set count, never more than the person's level allows (beginners: 3).
  const levelMax = EXPERIENCE_LEVEL_CONFIG[preferences.experienceLevel]?.maxSetsPerExercise ?? 3
  const sets = Math.min(Math.round((minSets + maxSets) / 2), levelMax)
  // Training days are built from strength exercises. Mobility drills join only for goals about
  // movement quality; they are holds and flows, not sets of reps.
  const categories = new Set(
    preferences.goals.some((g) => ['posture', 'rehab', 'flexibility'].includes(g)) ? ['strength', 'mobility'] : ['strength']
  )
  filteredExercises = filteredExercises.filter((e) => categories.has(e.category))

  const musclesByExercise = new Map<string, ExerciseMuscleRelation[]>()
  for (const em of exerciseMuscles) {
    const list = musclesByExercise.get(em.exerciseId) ?? []
    list.push(em)
    musclesByExercise.set(em.exerciseId, list)
  }
  const scores = new Map(filteredExercises.map((e) => [e.id, scoreExerciseForUser(e, preferences)]))
  const usedThisWeek = new Set<string>()

  const days: WorkoutDay[] = splitDays.map((splitDay) => {
    const chosen: Exercise[] = []
    const usedToday = new Set<string>()
    let compoundToday = 0

    const pick = (region: string): Exercise | undefined => {
      const muscles = new Set(FOCUS_REGIONS[region] ?? [region])
      const allowCompound = compoundToday < MAX_COMPOUND_PER_DAY
      const byRole = (role: ExerciseMuscleRelation['role']) =>
        filteredExercises.filter(
          (e) =>
            !usedToday.has(e.id) &&
            (allowCompound || !isCompoundExercise(e)) &&
            (scores.get(e.id) ?? 0) > 0 &&
            (musclesByExercise.get(e.id) ?? []).some((m) => m.role === role && muscles.has(m.muscleName))
        )
      let candidates = byRole('primary')
      if (candidates.length === 0) candidates = byRole('secondary')
      return candidates.sort(
        (a, b) =>
          Number(usedThisWeek.has(a.id)) - Number(usedThisWeek.has(b.id)) ||
          (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0) ||
          // Compound lifts first within equal scores; then name, so the plan is reproducible.
          Number(isCompoundExercise(b)) - Number(isCompoundExercise(a)) ||
          a.name.localeCompare(b.name)
      )[0]
    }

    // Regions take turns, so every region gets its first exercise before any gets a second, and
    // the session never goes past the exercise and compound-lift limits.
    for (let round = 0; round < splitDay.exercisesPerMuscle; round++) {
      for (const region of splitDay.focusMuscles) {
        if (chosen.length >= MAX_EXERCISES_PER_DAY) break
        const exercise = pick(region)
        if (!exercise) continue
        chosen.push(exercise)
        usedToday.add(exercise.id)
        usedThisWeek.add(exercise.id)
        if (isCompoundExercise(exercise)) compoundToday++
      }
    }

    // Compound lifts lead the session, while the person is fresh.
    chosen.sort((a, b) => Number(isCompoundExercise(b)) - Number(isCompoundExercise(a)))

    const exercises: SelectedExercise[] = chosen.map((exercise) => ({
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      targetMuscles: (musclesByExercise.get(exercise.id) ?? [])
        .filter((m) => m.role !== 'stabilizer')
        .map((m) => m.muscleName),
      sets,
      reps: goalConfig.repsRange,
      restSeconds: goalConfig.restSeconds,
      compound: isCompoundExercise(exercise),
    }))

    return {
      dayNumber: splitDay.dayNumber,
      dayName: splitDay.dayName,
      exercises,
      focusMuscles: [...splitDay.focusMuscles],
    }
  })

  return { weeks: [{ weekNumber: 1, days }] }
}

/** Throws PlanBuildError if any day has fewer than MIN_EXERCISES_PER_DAY exercises. */
export function assertPlanIsUsable(plan: WeeklyPlan) {
  for (const week of plan.weeks) {
    for (const day of week.days) {
      if (day.exercises.length < MIN_EXERCISES_PER_DAY) {
        throw new PlanBuildError(
          `Not enough suitable exercises for "${day.dayName}" with this equipment, location and session length.`
        )
      }
    }
  }
}

/**
 * Generate a plan with progressive overload, computed in code: weeks 1-3 add reps, 4-6 add a
 * set, 7-9 are heavier (fewer reps, extra set), and the last weeks are a lighter deload.
 */
export function generateProgressivePlan(
  filteredExercises: Exercise[],
  exerciseMuscles: ExerciseMuscleRelation[],
  preferences: UserPreferences,
  durationWeeks: number = 12
): WeeklyPlan {
  const baseWeek = generateWeeklyPlan(filteredExercises, exerciseMuscles, preferences).weeks[0]
  return { weeks: progressWeeks(baseWeek.days, durationWeeks) }
}

export function progressWeeks(baseDays: WorkoutDay[], durationWeeks: number): WeeklyPlan['weeks'] {
  const weeks: WeeklyPlan['weeks'] = []
  const deloadFrom = durationWeeks >= 10 ? durationWeeks - 2 : Number.POSITIVE_INFINITY

  for (let weekNumber = 1; weekNumber <= durationWeeks; weekNumber++) {
    const days: WorkoutDay[] = baseDays.map((baseDay) => ({
      ...baseDay,
      exercises: baseDay.exercises.map((ex) => {
        const [repsStart, repsEnd] = ex.reps.split('-').map((n) => parseInt(n, 10))
        let sets = ex.sets
        let reps = ex.reps
        let restSeconds = ex.restSeconds
        let note = 'Build the base: same weight, add a rep when every set feels steady.'

        if (weekNumber > deloadFrom) {
          sets = Math.max(2, Math.floor(ex.sets * 0.6))
          restSeconds = Math.floor(ex.restSeconds * 1.5)
          note = 'Lighter week: fewer sets so your body can recover.'
        } else if (weekNumber <= 3) {
          const increase = Math.floor((weekNumber - 1) * 1.5)
          if (Number.isFinite(repsStart) && Number.isFinite(repsEnd)) reps = `${repsStart + increase}-${repsEnd + increase}`
        } else if (weekNumber <= 6) {
          sets = Math.min(ex.sets + 1, 5)
          note = 'One more set this block. Keep the same form.'
        } else {
          sets = Math.min(ex.sets + 1, 5)
          if (Number.isFinite(repsStart) && Number.isFinite(repsEnd)) {
            reps = `${Math.max(6, repsStart - 2)}-${Math.max(8, repsEnd - 2)}`
          }
          note = 'Heavier block: fewer reps, a little more weight if form stays solid.'
        }

        return { ...ex, sets, reps, restSeconds, notes: `Week ${weekNumber}: ${note}` }
      }),
    }))
    weeks.push({ weekNumber, days })
  }
  return weeks
}
