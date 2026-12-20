import { PLANNER_CONDITIONS } from './conditions'

/**
 * Decides whether we may generate a plan for someone.
 *
 * No exercise has been classified for injuries by a qualified person yet, so generated plans
 * are paused for anyone who reports a condition or pain. Once the data in
 * `exercises.medicalFlags` has been reviewed, set MEDICAL_PLANS_ENABLED=true. The exercise
 * filter still leaves out anything that has not been marked safe for the condition.
 */

// The profile stores diet choices in the same list as medical conditions.
const DIET_WORDS = ['vegetarian', 'vegan', 'gluten', 'dairy', 'nut-free', 'low-carb', 'eggetarian', 'jain']
const NOTHING_REPORTED = new Set(['', 'none', 'no', 'nil', 'na', 'n/a', 'nothing', 'none reported'])

export const PLAN_RESTRICTED_CODE = 'MEDICAL_REVIEW_REQUIRED'

export const PLAN_RESTRICTED_MESSAGE =
  'You told us about a health condition, injury or pain. We can’t create a generated plan for you yet, ' +
  'because our exercises have not been checked by a health professional for those conditions. ' +
  'Please ask a doctor or physiotherapist which exercises suit you. ' +
  'You can still browse the exercise library and log your workouts.'

/** Turns stored or typed values into ids, dropping diet choices and "none". */
export function normalizeConditions(values: unknown): string[] {
  if (!Array.isArray(values)) return []
  const ids = new Set<string>()
  for (const value of values) {
    if (typeof value !== 'string') continue
    const text = value.trim().toLowerCase()
    if (NOTHING_REPORTED.has(text)) continue
    if (DIET_WORDS.some((word) => text.includes(word))) continue
    const id = text.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
    // Unknown text is kept as "other" so it is treated with care instead of ignored.
    ids.add(PLANNER_CONDITIONS.some((c) => c.id === id) ? id : 'other')
  }
  return Array.from(ids)
}

export type HealthReport = {
  conditions?: unknown[]
  affectedJoints?: unknown
  painAreas?: unknown
  exclusions?: Array<boolean | null | undefined>
}

export function hasHealthReport(report: HealthReport): boolean {
  return (
    (report.conditions ?? []).some((list) => normalizeConditions(list).length > 0) ||
    normalizeConditions(report.affectedJoints).length > 0 ||
    normalizeConditions(report.painAreas).length > 0 ||
    (report.exclusions ?? []).some(Boolean)
  )
}

export function isPlanRestricted(report: HealthReport): boolean {
  return process.env.MEDICAL_PLANS_ENABLED !== 'true' && hasHealthReport(report)
}
