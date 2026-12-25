import { and, desc, eq, gte } from 'drizzle-orm'
import { db } from '@/db'
import { painEntries, userMedicalHistory, users, weeklyCheckins, workoutPlans, workoutSessions } from '@/db/schema'
import { isCompletedSession } from '@/lib/workout-sessions'
import { normalizeConditions } from '@/lib/planner/safety'
import { completedOnPlan, plannedDaysPerWeek } from '@/lib/planner/adaptive'

/**
 * What the coach knows about the person (AI-11): a short, factual summary of their own record, so
 * answers can refer to their plan, recent training and health limits. It is passed to the model as
 * data, kept small (well under 2,000 characters), and holds no email, phone or payment details.
 */

const DAY = 86_400_000
const MAX_TEXT = 1800

export interface CoachFacts {
  firstName?: string
  age?: number
  experienceLevel?: string
  goals: string[]
  sessionMinutes?: number
  location?: string
  equipment: string[]
  conditions: string[]
  severity?: string
  avoid: string[]
  painAreas: string[]
  recentPain: Array<{ date: string; joints: string; redFlags: string[] }>
  plan?: { name: string; daysPerWeek: number | null; nextWorkout?: string; nextExercises: string[] }
  recentWorkouts: Array<{ date: string; name: string; minutes: number; difficulty?: string }>
  workoutsLast30Days: number
  lastCheckin?: { date: string; pain: boolean; suggestion?: string }
}

/** Cleans user-entered text: one line, no control characters, clipped. */
const clean = (value: unknown, max = 60) =>
  String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
const words = (id: string) => clean(id).replace(/_/g, ' ')
const day = (d: Date) => d.toISOString().slice(0, 10)
const list = (values: unknown, max = 8) => (Array.isArray(values) ? values : []).map((v) => words(String(v))).filter(Boolean).slice(0, max)

export async function loadCoachFacts(userId: string, now = new Date()): Promise<CoachFacts> {
  const [user] = await db
    .select({
      name: users.name,
      age: users.age,
      experienceLevel: users.experienceLevel,
      goals: users.goals,
      timeAvailability: users.timeAvailability,
      preferredLocation: users.preferredLocation,
      availableEquipment: users.availableEquipment,
      medicalConditions: users.medicalConditions,
      painAreas: users.painAreas,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)

  const [history] = await db.select().from(userMedicalHistory).where(eq(userMedicalHistory.userId, userId)).limit(1)
  const pains = await db
    .select({ recordedAt: painEntries.recordedAt, joints: painEntries.joints, redFlags: painEntries.redFlags })
    .from(painEntries)
    .where(and(eq(painEntries.userId, userId), gte(painEntries.recordedAt, new Date(now.getTime() - 14 * DAY))))
    .orderBy(desc(painEntries.recordedAt))
    .limit(3)
  const plan = await db.query.workoutPlans.findFirst({
    where: and(eq(workoutPlans.userId, userId), eq(workoutPlans.isActive, true)),
    columns: { id: true, name: true, planData: true },
  })
  const sessions = await db
    .select({ completedAt: workoutSessions.completedAt, dayName: workoutSessions.dayName, duration: workoutSessions.duration, difficulty: workoutSessions.difficulty })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), isCompletedSession, gte(workoutSessions.completedAt, new Date(now.getTime() - 30 * DAY))))
    .orderBy(desc(workoutSessions.completedAt))
  const [checkin] = await db
    .select({ weekStart: weeklyCheckins.weekStart, pain: weeklyCheckins.hadPainOrDiscomfort, adjustments: weeklyCheckins.adjustments })
    .from(weeklyCheckins)
    .where(and(eq(weeklyCheckins.userId, userId), gte(weeklyCheckins.weekStart, new Date(now.getTime() - 14 * DAY))))
    .orderBy(desc(weeklyCheckins.weekStart))
    .limit(1)

  const conditions = Array.from(new Set([...normalizeConditions(user?.medicalConditions), ...normalizeConditions(history?.medicalConditions)])).map(words)
  const avoid = [
    history?.excludeHeavyLifting && 'heavy lifting',
    history?.excludeHighImpactActivities && 'high-impact moves (jumping, running)',
    history?.excludeOverheadMovements && 'overhead movements',
  ].filter((x): x is string => Boolean(x))

  let planFacts: CoachFacts['plan']
  if (plan) {
    const days = (plan.planData as { weeks?: Array<{ weekNumber?: number; days?: Array<{ dayNumber?: number; dayName?: string; exercises?: Array<{ exerciseName?: string }> }> }> } | null)?.weeks ?? []
    const flat = days
      .slice()
      .sort((a, b) => (a.weekNumber ?? 0) - (b.weekNumber ?? 0))
      .flatMap((w) => (w.days ?? []).slice().sort((a, b) => (a.dayNumber ?? 0) - (b.dayNumber ?? 0)))
    const next = flat.length ? flat[(await completedOnPlan(userId, plan.id)) % flat.length] : undefined
    planFacts = {
      name: clean(plan.name),
      daysPerWeek: plannedDaysPerWeek(plan.planData),
      nextWorkout: next?.dayName ? clean(next.dayName) : undefined,
      nextExercises: (next?.exercises ?? []).map((e) => clean(e.exerciseName, 40)).filter(Boolean).slice(0, 8),
    }
  }

  return {
    firstName: user?.name ? clean(user.name.split(' ')[0], 30) : undefined,
    age: user?.age ?? undefined,
    experienceLevel: user?.experienceLevel ? words(user.experienceLevel) : undefined,
    goals: list(user?.goals, 4),
    sessionMinutes: user?.timeAvailability ?? undefined,
    location: user?.preferredLocation ? words(user.preferredLocation) : undefined,
    equipment: list(user?.availableEquipment, 10),
    conditions,
    severity: conditions.length && history?.severity ? words(history.severity) : undefined,
    avoid,
    painAreas: Array.from(new Set([...list(user?.painAreas), ...list(history?.affectedJoints)])).filter((p) => !['none', 'no'].includes(p)),
    recentPain: pains.map((p) => ({
      date: day(p.recordedAt),
      joints: Object.entries(p.joints || {})
        .filter(([, level]) => Number(level) > 0)
        .map(([joint, level]) => `${words(joint)} ${Number(level)}/10`)
        .slice(0, 4)
        .join(', '),
      redFlags: list(p.redFlags, 4),
    })),
    plan: planFacts,
    recentWorkouts: sessions.slice(0, 5).map((s) => ({
      date: day(s.completedAt!),
      name: clean(s.dayName, 40),
      minutes: s.duration,
      difficulty: s.difficulty ? words(s.difficulty) : undefined,
    })),
    workoutsLast30Days: sessions.length,
    lastCheckin: checkin
      ? { date: day(checkin.weekStart), pain: checkin.pain, suggestion: checkin.adjustments?.kind ? words(checkin.adjustments.kind) : undefined }
      : undefined,
  }
}

/** The facts as a short block of text for the model. */
export function formatCoachContext(f: CoachFacts, now = new Date()): string {
  const lines: string[] = []
  const about = [
    f.firstName && `Name: ${f.firstName}`,
    f.age && `age ${f.age}`,
    f.experienceLevel && `experience: ${f.experienceLevel}`,
    f.goals.length && `goal: ${f.goals.join(', ')}`,
  ].filter(Boolean)
  if (about.length) lines.push(`- ${about.join('; ')}`)
  const setup = [f.sessionMinutes && `${f.sessionMinutes} min sessions`, f.location && `trains at ${f.location}`, f.equipment.length && `equipment: ${f.equipment.join(', ')}`].filter(Boolean)
  if (setup.length) lines.push(`- ${setup.join('; ')}`)

  lines.push(
    f.conditions.length
      ? `- Health conditions they reported: ${f.conditions.join(', ')}${f.severity ? ` (${f.severity})` : ''}`
      : '- Health conditions they reported: none'
  )
  if (f.avoid.length) lines.push(`- They must avoid: ${f.avoid.join(', ')}`)
  if (f.painAreas.length) lines.push(`- Pain areas: ${f.painAreas.join(', ')}`)
  for (const p of f.recentPain) {
    lines.push(`- Pain logged ${p.date}: ${p.joints || 'no level given'}${p.redFlags.length ? `; warning signs ticked: ${p.redFlags.join(', ')}` : ''}`)
  }

  if (f.plan) {
    lines.push(`- Active plan: "${f.plan.name}"${f.plan.daysPerWeek ? `, ${f.plan.daysPerWeek} days a week` : ''}`)
    if (f.plan.nextWorkout) lines.push(`- Next workout: ${f.plan.nextWorkout}${f.plan.nextExercises.length ? ` (${f.plan.nextExercises.join(', ')})` : ''}`)
  } else {
    lines.push('- Active plan: none')
  }
  lines.push(`- Finished workouts in the last 30 days: ${f.workoutsLast30Days}`)
  for (const w of f.recentWorkouts) lines.push(`  - ${w.date}: ${w.name}, ${w.minutes} min${w.difficulty ? `, felt ${w.difficulty}` : ''}`)
  if (f.lastCheckin) {
    lines.push(`- Weekly check-in (week of ${f.lastCheckin.date}): ${f.lastCheckin.pain ? 'reported pain or discomfort' : 'no pain reported'}`)
  }

  // Each fact stays on its own line whatever the stored text holds, so none can start a new section.
  const safe = lines.map((l) => l.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' '))
  const text = `Today is ${day(now)}.\n${safe.join('\n')}`
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text
}

export async function buildCoachContext(userId: string, now = new Date()): Promise<string> {
  return formatCoachContext(await loadCoachFacts(userId, now), now)
}
