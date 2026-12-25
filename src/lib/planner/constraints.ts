import type { WeeklyPlan, WorkoutDay, SelectedExercise, UserPreferences } from './types'
import { FOCUS_REGIONS, MAX_COMPOUND_PER_DAY, MAX_EXERCISES_PER_DAY } from './generator'

interface ConstraintOptions {
  maxExercisesPerSession?: number // default: 6
  maxDurationMinutes?: number // default: 60
  maxCompoundPerDay?: number // default: 2
}

function estimateDayDurationMinutes(day: WorkoutDay): number {
  // Very pragmatic estimator: ~60s per set + planned rest per set
  // If reps are a range, ignore for estimation.
  let minutes = 0
  for (const ex of day.exercises) {
    const perSetSeconds = 60 + (ex.restSeconds || 60)
    minutes += (ex.sets || 3) * perSetSeconds / 60
  }
  return Math.round(minutes)
}

function isCompound(exercise: SelectedExercise): boolean {
  // The generator knows from the movement pattern; for older plans, several target muscles is the hint.
  if (typeof exercise.compound === 'boolean') return exercise.compound
  const targets = exercise.targetMuscles || []
  return targets.length > 1
}

function limitExercisesPerSession(day: WorkoutDay, maxExercises: number): WorkoutDay {
  if (day.exercises.length <= maxExercises) return day
  return { ...day, exercises: day.exercises.slice(0, maxExercises) }
}

function limitCompoundPerDay(day: WorkoutDay, maxCompound: number): WorkoutDay {
  let compoundCount = 0
  const filtered: SelectedExercise[] = []

  for (const ex of day.exercises) {
    if (isCompound(ex)) {
      if (compoundCount < maxCompound) {
        compoundCount++
        filtered.push(ex)
      } else {
        // Skip extra compound lifts beyond the cap
        continue
      }
    } else {
      filtered.push(ex)
    }
  }

  return { ...day, exercises: filtered }
}

function limitDuration(day: WorkoutDay, maxMinutes: number): WorkoutDay {
  // Greedy trim from the end until duration <= maxMinutes
  const trimmed = { ...day, exercises: [...day.exercises] }
  while (trimmed.exercises.length > 0 && estimateDayDurationMinutes(trimmed) > maxMinutes) {
    trimmed.exercises.pop()
  }
  return trimmed
}

const regionMuscles = (focus: string[]) => new Set(focus.flatMap((f) => FOCUS_REGIONS[f] ?? [f]))

function enforceMuscleRest(weekDays: WorkoutDay[]): WorkoutDay[] {
  // Avoid training the same muscles on back-to-back days (day numbers one apart). Focus regions
  // ("back") are expanded to muscles ("lats", ...) so they compare with the exercises' targets.
  return weekDays.map((day) => {
    const yesterday = weekDays.find((d) => d.dayNumber === day.dayNumber - 1)
    if (!yesterday) return day
    const tired = regionMuscles(yesterday.focusMuscles)
    const overlap = [...regionMuscles(day.focusMuscles)].some((m) => tired.has(m))
    if (!overlap) return day
    return {
      ...day,
      exercises: day.exercises.filter((ex) => (ex.targetMuscles || []).every((m) => !tired.has(m))),
    }
  })
}

export function applyHardConstraints(plan: WeeklyPlan, preferences: UserPreferences, opts?: ConstraintOptions): WeeklyPlan {
  const options: Required<ConstraintOptions> = {
    maxExercisesPerSession: opts?.maxExercisesPerSession ?? MAX_EXERCISES_PER_DAY,
    maxDurationMinutes: Math.min(opts?.maxDurationMinutes ?? 60, preferences.timeAvailability || 60),
    maxCompoundPerDay: opts?.maxCompoundPerDay ?? MAX_COMPOUND_PER_DAY,
  }

  const adjustedWeeks = plan.weeks.map((week) => {
    // First, apply consecutive-day muscle rest rules within this week
    const restedDays = enforceMuscleRest(week.days)

    const constrainedDays = restedDays.map((day) => {
      let d = { ...day }
      d = limitExercisesPerSession(d, options.maxExercisesPerSession)
      d = limitCompoundPerDay(d, options.maxCompoundPerDay)
      d = limitDuration(d, options.maxDurationMinutes)
      return d
    })

    return { ...week, days: constrainedDays }
  })

  return { weeks: adjustedWeeks }
}
