import { db } from '@/db'
import { workoutLogs, workoutPlans, workoutSessions } from '@/db/schema'
import { and, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm'
import { isCompletedSession } from '@/lib/workout-sessions'

/**
 * Weekly check-in advice (AI-07).
 *
 * Every number here comes from the person's own record: completed workouts counted against the
 * days their active plan asks for, and effort (RPE) and energy only where they logged it. When the
 * record is too thin, the answer is "not enough data", not advice built from defaults. A change is
 * only a proposal; nothing in the plan moves until the person accepts it (see applyProposal).
 */

const DAY_MS = 86_400_000
/** Finished workouts needed in the window before any change is suggested. */
export const MIN_SESSIONS_FOR_ADVICE = 2
/** Logged values needed before an average counts as a measurement. */
const MIN_RPE_SAMPLES = 3
const MIN_ENERGY_SAMPLES = 3
/** Adherence is judged only over at least a week of the current plan. */
const MIN_DAYS_FOR_ADHERENCE = 7
const MAX_SETS = 6

export interface PerformanceSummary {
  /** Training days a week in the active plan; null with no plan. */
  plannedPerWeek: number | null
  /** Days the window covers: up to 14, fewer when the plan started more recently. */
  windowDays: number
  completedSessions: number
  /** Workouts the plan asked for in the window; null when there is no plan or under a week of it. */
  expectedSessions: number | null
  completionRate: number | null
  averageRPE: number | null
  rpeSamples: number
  averageEnergy: number | null
  energySamples: number
}

export interface CheckinFeedback {
  feltStrongerOrLighter: boolean
  planEasyToFollow: number
  hadPainOrDiscomfort: boolean
}

export type ProposalKind = 'not_enough_data' | 'maintain' | 'ease_off' | 'reduce' | 'deload' | 'progress'

export interface Proposal {
  kind: ProposalKind
  shouldDeload: boolean
  /** -0.4 = 40% fewer sets, +0.1 = a little more. 0 = no change to the plan. */
  volumeChange: number
  intensityChange: 'reduce' | 'maintain' | 'increase'
  reason: string
  /** Shown with pain: when to stop and get assessed. Never a diagnosis. */
  careAdvice?: string
}

export const CARE_ADVICE =
  'Skip any movement that hurts. If the pain is sharp, lasts more than a few days, or comes with numbness, tingling, swelling or weakness, stop training that area and get it checked by a doctor or physiotherapist.'

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Days a week in a stored plan (either the current or the legacy shape); null when unreadable. */
export function plannedDaysPerWeek(planData: unknown): number | null {
  const weeks = (planData as { weeks?: Array<{ days?: unknown[] }> } | null)?.weeks
  const days = Array.isArray(weeks) ? weeks[0]?.days : null
  return Array.isArray(days) && days.length > 0 ? days.length : null
}

/** Summarises the last `daysToAnalyze` days from the person's own completed workouts and logs. */
export async function analyzeRecentPerformance(
  userId: string,
  daysToAnalyze = 14,
  now = new Date()
): Promise<PerformanceSummary> {
  const activePlan = await db.query.workoutPlans.findFirst({
    where: and(eq(workoutPlans.userId, userId), eq(workoutPlans.isActive, true)),
    columns: { planData: true, createdAt: true },
  })
  const plannedPerWeek = activePlan ? plannedDaysPerWeek(activePlan.planData) : null

  let since = new Date(now.getTime() - daysToAnalyze * DAY_MS)
  // A plan started last Tuesday cannot have been missed for two weeks.
  if (plannedPerWeek && activePlan?.createdAt && activePlan.createdAt > since) since = activePlan.createdAt
  const windowDays = Math.max(0, Math.round((now.getTime() - since.getTime()) / DAY_MS))

  const sessions = await db
    .select({ id: workoutSessions.id, energyLevel: workoutSessions.energyLevel })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), isCompletedSession, gte(workoutSessions.completedAt, since)))

  const rpeValues = sessions.length
    ? (
        await db
          .select({ rpe: workoutLogs.rpe })
          .from(workoutLogs)
          .where(and(inArray(workoutLogs.sessionId, sessions.map((s) => s.id)), isNotNull(workoutLogs.rpe)))
      ).map((l) => Number(l.rpe))
    : []
  const energyValues = sessions.map((s) => s.energyLevel).filter((e): e is number => typeof e === 'number' && e > 0)

  return summarise({ plannedPerWeek, windowDays, completedSessions: sessions.length, rpeValues, energyValues })
}

/** The arithmetic of analyzeRecentPerformance, separate so it can be checked by hand. */
export function summarise(input: {
  plannedPerWeek: number | null
  windowDays: number
  completedSessions: number
  rpeValues: number[]
  energyValues: number[]
}): PerformanceSummary {
  const { plannedPerWeek, windowDays, completedSessions, rpeValues, energyValues } = input
  const expectedSessions =
    plannedPerWeek && windowDays >= MIN_DAYS_FOR_ADHERENCE ? Math.max(1, Math.round((plannedPerWeek * windowDays) / 7)) : null
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
  return {
    plannedPerWeek,
    windowDays,
    completedSessions,
    expectedSessions,
    completionRate: expectedSessions ? Math.min(1, completedSessions / expectedSessions) : null,
    averageRPE: rpeValues.length >= MIN_RPE_SAMPLES ? mean(rpeValues) : null,
    rpeSamples: rpeValues.length,
    averageEnergy: energyValues.length >= MIN_ENERGY_SAMPLES ? mean(energyValues) : null,
    energySamples: energyValues.length,
  }
}

/**
 * The suggestion for this week, in order of what matters most: pain, then whether there is enough
 * to go on, then missed workouts, effort, energy, how the plan feels, and finally progress.
 */
export function proposeAdjustment(data: PerformanceSummary, feedback: CheckinFeedback): Proposal {
  const done = `You finished ${plural(data.completedSessions, 'workout')} in the last ${plural(data.windowDays, 'day')}`
  const ofPlanned = data.expectedSessions
    ? `You finished ${data.completedSessions} of the ${plural(data.expectedSessions, 'workout')} your plan had in the last ${plural(data.windowDays, 'day')}`
    : done

  if (feedback.hadPainOrDiscomfort) {
    return {
      kind: 'ease_off',
      shouldDeload: false,
      volumeChange: -0.2,
      intensityChange: 'reduce',
      reason: 'You reported pain or discomfort, so the suggestion is an easier week: fewer sets, and leave 2–3 reps in reserve.',
      careAdvice: CARE_ADVICE,
    }
  }

  if (data.completedSessions < MIN_SESSIONS_FOR_ADVICE) {
    return {
      kind: 'not_enough_data',
      shouldDeload: false,
      volumeChange: 0,
      intensityChange: 'maintain',
      reason: `${done}. Suggestions start after ${MIN_SESSIONS_FOR_ADVICE} finished workouts, so keep following your plan for now.`,
    }
  }

  if (data.completionRate !== null && data.completionRate < 0.6) {
    return {
      kind: 'reduce',
      shouldDeload: false,
      volumeChange: -0.2,
      intensityChange: 'maintain',
      reason: `${ofPlanned}. Slightly shorter workouts can make the week easier to keep up.`,
    }
  }

  if (data.averageRPE !== null && data.averageRPE > 8) {
    return {
      kind: 'deload',
      shouldDeload: true,
      volumeChange: -0.4,
      intensityChange: 'reduce',
      reason: `Your logged effort averaged ${data.averageRPE.toFixed(1)}/10 over ${plural(data.rpeSamples, 'set')}. A lighter week helps you recover before pushing on.`,
    }
  }

  if (data.averageEnergy !== null && data.averageEnergy < 5) {
    return {
      kind: 'reduce',
      shouldDeload: false,
      volumeChange: -0.15,
      intensityChange: 'reduce',
      reason: `Your energy averaged ${data.averageEnergy.toFixed(1)}/10 over ${plural(data.energySamples, 'workout')}. Easing off a little this week can help you recover.`,
    }
  }

  if (!feedback.feltStrongerOrLighter && feedback.planEasyToFollow <= 2) {
    return {
      kind: 'reduce',
      shouldDeload: false,
      volumeChange: -0.2,
      intensityChange: 'maintain',
      reason: 'You said the plan is hard to follow and you do not feel stronger yet. Fewer sets for a week can make it easier to keep going.',
    }
  }

  // Progress needs proof the plan is being done: at least 80% of planned workouts.
  if (data.completionRate !== null && data.completionRate >= 0.8) {
    const rpe = data.averageRPE
    if (rpe !== null && rpe < 6 && data.completionRate >= 0.9) {
      return {
        kind: 'progress',
        shouldDeload: false,
        volumeChange: 0.1,
        intensityChange: 'increase',
        reason: `${ofPlanned}, and your logged effort averaged ${rpe.toFixed(1)}/10. You have room for one more set.`,
      }
    }
    if ((rpe !== null && rpe >= 6 && rpe <= 7.5) || (rpe === null && feedback.feltStrongerOrLighter && feedback.planEasyToFollow >= 4)) {
      return {
        kind: 'progress',
        shouldDeload: false,
        volumeChange: 0.05,
        intensityChange: 'increase',
        reason:
          rpe !== null
            ? `${ofPlanned}, with effort at a manageable ${rpe.toFixed(1)}/10. One extra set is a small step up.`
            : `${ofPlanned}, and the plan feels manageable. One extra set is a small step up.`,
      }
    }
  }

  return {
    kind: 'maintain',
    shouldDeload: false,
    volumeChange: 0,
    intensityChange: 'maintain',
    reason:
      data.completionRate === null
        ? `${done}. Keep following your plan; after a full week of it, the check-in can compare what you did with what it asked for.`
        : `${ofPlanned}. Your plan looks right for now.`,
  }
}

/** Whether a proposal would change the plan if accepted. */
export function changesPlan(p: Pick<Proposal, 'volumeChange' | 'intensityChange'>): boolean {
  return p.volumeChange !== 0 || p.intensityChange !== 'maintain'
}

export interface PlanChange {
  dayName: string
  exerciseName: string
  setsFrom: number
  setsTo: number
}

type StoredPlan = {
  weeks: Array<{
    weekNumber?: number
    days: Array<{
      dayNumber?: number
      dayName?: string
      exercises: Array<{ exerciseName?: string; sets: number; notes?: string; [k: string]: unknown }>
      [k: string]: unknown
    }>
    [k: string]: unknown
  }>
}

const NOTE = {
  reduce: 'Adjusted after your check-in: leave 2–3 reps in reserve.',
  increase: 'Adjusted after your check-in: one extra set.',
} as const

/**
 * Applies a proposal to the next `count` workouts of a plan, starting where the person is now
 * (`startIndex`, the same position Today uses). Returns a new plan and the list of set changes;
 * the input is not changed. Fewer sets: each exercise scaled, never below 1. More: one extra set on
 * each day's first exercise, at most 6.
 */
export function applyProposal(
  planData: StoredPlan,
  proposal: Pick<Proposal, 'volumeChange' | 'intensityChange'>,
  startIndex: number,
  count: number
): { planData: StoredPlan; changes: PlanChange[]; workouts: number } {
  const plan = structuredClone(planData)
  const days = plan.weeks
    .slice()
    .sort((a, b) => (a.weekNumber ?? 0) - (b.weekNumber ?? 0))
    .flatMap((w) => w.days.slice().sort((a, b) => (a.dayNumber ?? 0) - (b.dayNumber ?? 0)))
  const changes: PlanChange[] = []
  if (days.length === 0) return { planData: plan, changes, workouts: 0 }

  const n = Math.min(count, days.length)
  for (let i = 0; i < n; i++) {
    const day = days[(startIndex + i) % days.length]
    day.exercises.forEach((ex, idx) => {
      const from = Number(ex.sets) || 1
      let to = from
      if (proposal.volumeChange < 0) to = Math.max(1, Math.round(from * (1 + proposal.volumeChange)))
      else if (proposal.volumeChange > 0 && idx === 0) to = Math.min(MAX_SETS, from + 1)
      if (to !== from) {
        ex.sets = to
        changes.push({ dayName: day.dayName || `Day ${day.dayNumber ?? i + 1}`, exerciseName: ex.exerciseName || 'Exercise', setsFrom: from, setsTo: to })
      }
      const note = proposal.intensityChange === 'reduce' ? NOTE.reduce : to > from ? NOTE.increase : null
      if (note && !(ex.notes || '').includes(note)) ex.notes = ex.notes ? `${ex.notes} ${note}` : note
    })
  }
  return { planData: plan, changes, workouts: n }
}

/** Where the person is in a plan: the same rule Today uses to pick the next workout. */
export async function completedOnPlan(userId: string, planId: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)` })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.planId, planId), isCompletedSession))
  return Number(row?.count || 0)
}
