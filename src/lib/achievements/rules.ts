import { daysBetween, dayKey, longestWeekStreak, maxWorkoutsInWindow, setVolume, weekStreak } from '@/lib/metrics/training'

/**
 * The one achievement rule set (WRK-04). Each rule has a stable slug (the badge row's key), a
 * target, and a measure computed only from completed work. They reward showing up steadily, not
 * training through pain or without rest: the old "pain-free", "perfect form" (form was never
 * measured), "7 days in a row" and "90-minute session" badges are not carried over.
 */

export interface AchievementStats {
  /** Completion times of finished workouts, oldest first. */
  completedAt: Date[]
  /** Non-warm-up sets, oldest first. */
  sets: Array<{ sessionId: string | null; exerciseId: string; weight: number | null; reps: number | null; performedAt: Date }>
  checkins: number
  tz: string
  today: string
}

export interface AchievementRule {
  slug: string
  name: string
  description: string
  icon: string
  target: number
  /** The person's best value so far for this rule; earned when it reaches the target. */
  measure: (s: AchievementStats) => number
}

/** Most volume (kg) lifted in one workout. */
function bestSessionVolume(s: AchievementStats): number {
  const bySession = new Map<string, number>()
  for (const set of s.sets) {
    if (!set.sessionId) continue
    bySession.set(set.sessionId, (bySession.get(set.sessionId) ?? 0) + setVolume(set))
  }
  return Math.max(0, ...bySession.values())
}

/** 1 if any set beat the heaviest earlier weight for that exercise (with at least one earlier set). */
function hasPersonalRecord(s: AchievementStats): number {
  const best = new Map<string, number>()
  for (const set of s.sets) {
    const w = Number(set.weight)
    if (!Number.isFinite(w) || w <= 0 || !(Number(set.reps) > 0)) continue
    const prev = best.get(set.exerciseId)
    if (prev !== undefined && w > prev) return 1
    best.set(set.exerciseId, Math.max(prev ?? 0, w))
  }
  return 0
}

/** 1 if a workout came after a break of 14 days or more. */
function cameBack(s: AchievementStats): number {
  const days = s.completedAt.map((d) => dayKey(d, s.tz)).sort()
  for (let i = 1; i < days.length; i++) if (daysBetween(days[i - 1], days[i]) >= 14) return 1
  return 0
}

export const ACHIEVEMENT_RULES: AchievementRule[] = [
  { slug: 'first_workout', name: 'Getting started', description: 'Finish your first workout.', icon: 'flag', target: 1, measure: (s) => s.completedAt.length },
  { slug: 'workouts_10', name: 'Ten done', description: 'Finish 10 workouts.', icon: 'dumbbell', target: 10, measure: (s) => s.completedAt.length },
  { slug: 'workouts_50', name: 'Fifty strong', description: 'Finish 50 workouts.', icon: 'medal', target: 50, measure: (s) => s.completedAt.length },
  { slug: 'month_12', name: 'Busy month', description: 'Finish 12 workouts within 30 days.', icon: 'calendar', target: 12, measure: (s) => maxWorkoutsInWindow(s.completedAt, 30, s.tz) },
  {
    slug: 'steady_4_weeks',
    name: 'Steady month',
    description: 'Train at least twice a week for 4 weeks in a row.',
    icon: 'trend',
    target: 4,
    measure: (s) => Math.max(longestWeekStreak(s.completedAt, 2, s.tz), weekStreak(s.completedAt, s.today, 2, s.tz)),
  },
  {
    slug: 'steady_12_weeks',
    name: 'Habit formed',
    description: 'Train at least twice a week for 12 weeks in a row.',
    icon: 'star',
    target: 12,
    measure: (s) => Math.max(longestWeekStreak(s.completedAt, 2, s.tz), weekStreak(s.completedAt, s.today, 2, s.tz)),
  },
  { slug: 'first_pr', name: 'Personal best', description: 'Lift more than ever before on any exercise.', icon: 'trophy', target: 1, measure: hasPersonalRecord },
  { slug: 'volume_1000', name: 'Tonne session', description: 'Lift 1,000 kg in total (weight × reps) in one workout.', icon: 'weight', target: 1000, measure: bestSessionVolume },
  { slug: 'comeback', name: 'Welcome back', description: 'Return to training after a break of two weeks or more.', icon: 'return', target: 1, measure: cameBack },
  { slug: 'checkins_4', name: 'Checking in', description: 'Complete 4 weekly check-ins.', icon: 'check', target: 4, measure: (s) => s.checkins },
]

export function evaluate(stats: AchievementStats) {
  return ACHIEVEMENT_RULES.map((rule) => {
    const value = rule.measure(stats)
    return { rule, value, met: value >= rule.target, progress: Math.min(100, Math.round((value / rule.target) * 100)) }
  })
}
