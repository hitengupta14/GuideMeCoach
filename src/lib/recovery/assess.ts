/**
 * Recovery status (AI-09). Pain and warning signs lead: a warning sign logged in the last week
 * means "get checked" with no score, and strong recent pain means rest whatever the training
 * numbers say. With nothing logged there is no score at all, rather than "100, excellent".
 * Pure, so every rule can be checked by hand in tests.
 */

export type RecoveryStatus = 'not_enough_data' | 'see_professional' | 'pain' | 'excellent' | 'good' | 'fair' | 'poor'

export interface RecoveryInput {
  now: Date
  /** Completed workouts in the last 14 days. */
  sessions: Array<{ completedAt: Date; duration: number; energyLevel: number | null; difficulty: string | null }>
  /** RPE values logged in the last 7 days. */
  rpe: number[]
  /** Pain check-ins in the last 7 days. */
  pain: Array<{ recordedAt: Date; joints: Record<string, number>; redFlags: string[] }>
  /** Soreness check-ins in the last 7 days. */
  soreness: Array<{ recordedAt: Date; areas: Record<string, number> }>
  /** Average sleep hours a night from a wearable, last 7 days; null when none. */
  sleepHours: number | null
}

export interface RecoveryResult {
  recoveryScore: number | null
  status: RecoveryStatus
  headline: string
  careAdvice: string | null
  factors: Array<{ factor: string; impact: number; value: string }>
  recommendations: string[]
  summary: {
    workoutsThisWeek: number
    workoutsLast14Days: number
    avgSessionDuration: number
    restDaysThisWeek: number
    averageRPE: string
  }
}

const DAY = 86_400_000
const words = (s: string) => s.replace(/_/g, ' ')

const FLAG_LABELS: Record<string, string> = {
  chest_pain: 'chest pain or pressure',
  dizziness: 'dizziness or faintness',
  numbness_tingling: 'numbness or tingling',
  sharp_radiating_pain: 'sharp or radiating pain',
  swelling: 'swelling',
  unusual_weakness: 'unusual weakness',
}
/** Signs that can need help straight away rather than an appointment. */
const EMERGENCY_FLAGS = new Set(['chest_pain', 'dizziness'])

/** Care advice for warning signs, or for strong pain. Never a diagnosis. */
export function careAdviceFor(redFlags: string[], maxPain: number): string | null {
  if (redFlags.some((f) => EMERGENCY_FLAGS.has(f))) {
    return 'Chest pain, pressure or feeling faint can need medical help straight away. Stop exercising, and if it is happening now or comes back, call 112 (or your local emergency number). Please see a doctor before you train again.'
  }
  if (redFlags.length > 0) {
    const signs = redFlags.map((f) => FLAG_LABELS[f] ?? words(f)).join(', ')
    return `You logged ${signs}. Please get this checked by a doctor or physiotherapist before you train that area again, and stop any exercise that brings it on. If it gets worse quickly, or comes with chest pain, fainting or trouble breathing, call 112.`
  }
  if (maxPain >= 7) {
    return 'That is strong pain. Rest the area and skip exercises that load it. If it has not eased in a few days, or keeps coming back, get it checked by a doctor or physiotherapist.'
  }
  return null
}

const DIFFICULTY: Record<string, number> = { easy: 3, moderate: 5, medium: 5, hard: 8 }

/**
 * What the pain check-ins say: warning signs from the last week, and the strongest pain per joint
 * from the last three days. Shared by the recovery status and Today, so both give the same advice.
 */
export function readPainCheckins(pain: RecoveryInput['pain'], now: Date) {
  const redFlags = Array.from(new Set(pain.filter((p) => p.recordedAt.getTime() >= now.getTime() - 7 * DAY).flatMap((p) => p.redFlags)))
  const painByJoint = new Map<string, number>()
  for (const p of pain) {
    if (p.recordedAt.getTime() < now.getTime() - 3 * DAY) continue
    for (const [joint, level] of Object.entries(p.joints)) {
      const n = Number(level)
      if (n > 0) painByJoint.set(joint, Math.max(painByJoint.get(joint) ?? 0, n))
    }
  }
  const maxPain = Math.max(0, ...painByJoint.values())
  return { redFlags, painByJoint, maxPain, careAdvice: careAdviceFor(redFlags, maxPain) }
}

export function assessRecovery(input: RecoveryInput): RecoveryResult {
  const { now } = input
  const weekAgo = now.getTime() - 7 * DAY
  const week = input.sessions.filter((s) => s.completedAt.getTime() >= weekAgo)
  const avgDuration = week.length ? Math.round(week.reduce((a, s) => a + s.duration, 0) / week.length) : 0
  const rpe = input.rpe.filter((r) => r > 0 && r <= 10)
  const avgRpe = rpe.length ? rpe.reduce((a, b) => a + b, 0) / rpe.length : null
  const trainingDays = new Set(week.map((s) => s.completedAt.toISOString().slice(0, 10))).size
  const restDays = 7 - Math.min(trainingDays, 7)
  const summary = {
    workoutsThisWeek: week.length,
    workoutsLast14Days: input.sessions.length,
    avgSessionDuration: avgDuration,
    restDaysThisWeek: restDays,
    averageRPE: avgRpe === null ? 'N/A' : avgRpe.toFixed(1),
  }
  const factors: RecoveryResult['factors'] = []
  const recommendations: string[] = []

  // Pain and warning signs first.
  const { redFlags, painByJoint, maxPain } = readPainCheckins(input.pain, now)
  const recentPain = input.pain.filter((p) => p.recordedAt.getTime() >= now.getTime() - 3 * DAY)
  const painText = Array.from(painByJoint.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([j, n]) => `${words(j)} ${n}/10`)
    .join(', ')
  const careAdvice = careAdviceFor(redFlags, maxPain)

  if (redFlags.length > 0) {
    factors.push({ factor: 'Warning signs logged', impact: 0, value: redFlags.map((f) => FLAG_LABELS[f] ?? words(f)).join(', ') })
    return {
      recoveryScore: null,
      status: 'see_professional',
      headline: 'Get checked before you train',
      careAdvice,
      factors,
      recommendations: ['Hold off on training until a doctor or physiotherapist has looked at what you logged.'],
      summary,
    }
  }

  const hasTrainingData = input.sessions.length > 0
  const hasOtherData = input.soreness.length > 0 || input.sleepHours !== null || recentPain.length > 0
  if (!hasTrainingData && !hasOtherData) {
    return {
      recoveryScore: null,
      status: 'not_enough_data',
      headline: 'Not enough data yet',
      careAdvice: null,
      factors: [],
      recommendations: ['Finish a workout, or log soreness or pain, to see how recovered you are.'],
      summary,
    }
  }

  let score = 75
  const add = (factor: string, impact: number, value: string) => {
    score += impact
    factors.push({ factor, impact, value })
  }

  if (week.length === 0) add('No workouts this week', 5, hasTrainingData ? 'Rested since your last workout' : 'No workouts logged')
  else if (week.length <= 2) add('Light week', 5, `${week.length} workout${week.length === 1 ? '' : 's'}`)
  else if (week.length <= 4) add('Moderate week', 0, `${week.length} workouts`)
  else if (week.length <= 6) add('Busy week', -10, `${week.length} workouts`)
  else add('Very busy week', -20, `${week.length} workouts`)

  if (avgRpe !== null) {
    if (avgRpe >= 9) add('Very hard sets', -20, `Average RPE ${avgRpe.toFixed(1)}/10`)
    else if (avgRpe >= 8) add('Hard sets', -10, `Average RPE ${avgRpe.toFixed(1)}/10`)
    else add('Effort', 0, `Average RPE ${avgRpe.toFixed(1)}/10`)
  }

  const energy = week.map((s) => s.energyLevel).filter((e): e is number => typeof e === 'number' && e > 0)
  if (energy.length) {
    const e = energy.reduce((a, b) => a + b, 0) / energy.length
    if (e < 3) add('Very low energy', -20, `Average ${e.toFixed(1)}/10`)
    else if (e < 5) add('Low energy', -10, `Average ${e.toFixed(1)}/10`)
    else if (e >= 8) add('High energy', 5, `Average ${e.toFixed(1)}/10`)
    else add('Energy', 0, `Average ${e.toFixed(1)}/10`)
  }

  const difficulty = week.map((s) => DIFFICULTY[String(s.difficulty ?? '').toLowerCase()]).filter((d): d is number => d !== undefined)
  if (difficulty.length) {
    const hard = difficulty.filter((d) => d >= 8).length
    if (hard / difficulty.length > 0.5) add('Mostly hard workouts', -5, `${hard} of ${difficulty.length} felt hard`)
  }

  if (week.length > 0) {
    if (restDays === 0) add('No rest days', -20, 'Trained every day this week')
    else if (restDays === 1) add('One rest day', -5, '1 rest day this week')
  }

  const sore = input.soreness.filter((s) => s.recordedAt.getTime() >= now.getTime() - 2 * DAY)
  const maxSore = Math.max(0, ...sore.flatMap((s) => Object.values(s.areas).map(Number)))
  if (maxSore >= 7) add('Very sore', -15, `Up to ${maxSore}/10 in the last 2 days`)
  else if (maxSore >= 4) add('Sore', -5, `Up to ${maxSore}/10 in the last 2 days`)

  if (input.sleepHours !== null) {
    const h = input.sleepHours
    if (h < 6) add('Short sleep', -15, `${h.toFixed(1)} h a night`)
    else if (h < 7) add('Sleep', -5, `${h.toFixed(1)} h a night`)
    else add('Sleep', 0, `${h.toFixed(1)} h a night`)
  }

  score = Math.max(0, Math.min(100, Math.round(score)))

  // Pain caps the result: a good training week does not outweigh a sore joint.
  if (maxPain >= 7) {
    score = Math.min(score, 30)
    factors.unshift({ factor: 'Strong pain logged', impact: 0, value: painText })
  } else if (maxPain >= 4) {
    score = Math.min(score, 59)
    factors.unshift({ factor: 'Pain logged', impact: 0, value: painText })
    recommendations.push(`Go easy on anything that loads your ${Array.from(painByJoint.keys()).map(words).join(' or ')}, and stop if it hurts.`)
  }

  let status: RecoveryStatus = score >= 80 ? 'excellent' : score >= 60 ? 'good' : score >= 40 ? 'fair' : 'poor'
  if (maxPain >= 7) status = 'pain'

  const headline =
    status === 'pain'
      ? 'Rest the painful area'
      : status === 'excellent'
        ? 'Well recovered'
        : status === 'good'
          ? 'Recovered enough to train'
          : status === 'fair'
            ? 'Partly recovered'
            : 'Needs rest'

  if (status === 'pain') recommendations.push('Skip exercises that load the painful area until it settles.')
  else if (score < 40) recommendations.push('Take a full rest day, and keep the next session light.')
  else if (score < 60) recommendations.push('Keep today light: easier sets or some mobility work.')
  if (restDays === 0 && week.length > 0) recommendations.push('Take at least one full rest day this week.')
  if (input.sleepHours !== null && input.sleepHours < 7) recommendations.push('Aim for 7–9 hours of sleep.')
  if (status === 'excellent' || status === 'good') recommendations.push('Recovery looks fine. Keep following your plan.')

  return { recoveryScore: score, status, headline, careAdvice, factors, recommendations, summary }
}
