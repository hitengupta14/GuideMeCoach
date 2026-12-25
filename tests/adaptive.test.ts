import { createUser, request } from './helpers'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { eq } from 'drizzle-orm'
import { client, db } from '@/db'
import { weeklyCheckins, workoutPlans, workoutSessions } from '@/db/schema'
import { POST as checkin } from '@/app/api/feedback/weekly-checkin/route'
import { POST as decide } from '@/app/api/feedback/weekly-checkin/[id]/route'
import { applyProposal, proposeAdjustment, summarise } from '@/lib/planner/adaptive'

after(() => client.end())

const DAY = 86_400_000
const fine = { feltStrongerOrLighter: true, planEasyToFollow: 4, hadPainOrDiscomfort: false }
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

// Cases from the audit (AI-07): zero, low, perfect and overreaching histories.

test('no history gets "not enough data", not "workouts feel easy"', () => {
  for (const plannedPerWeek of [null, 3]) {
    const p = proposeAdjustment(summarise({ plannedPerWeek, windowDays: 14, completedSessions: 0, rpeValues: [], energyValues: [] }), fine)
    assert.equal(p.kind, 'not_enough_data')
    assert.equal(p.volumeChange, 0)
    assert.match(p.reason, /0 workouts/)
  }
})

test("a perfect week on a 3-day plan is not called missed, and the person's schedule is used", () => {
  const data = summarise({ plannedPerWeek: 3, windowDays: 14, completedSessions: 6, rpeValues: [], energyValues: [] })
  assert.equal(data.expectedSessions, 6)
  assert.equal(data.completionRate, 1)
  const p = proposeAdjustment(data, fine)
  assert.equal(p.kind, 'progress')
  assert.ok(p.volumeChange > 0 && p.volumeChange <= 0.1)
  assert.match(p.reason, /6 of the 6 workouts/)

  // Without a good-feeling answer and without logged effort, there is no reason to push.
  assert.equal(proposeAdjustment(data, { ...fine, planEasyToFollow: 3 }).kind, 'maintain')
})

test('a low week is measured against the plan, and a plan started days ago is not judged', () => {
  const low = proposeAdjustment(summarise({ plannedPerWeek: 3, windowDays: 14, completedSessions: 2, rpeValues: [], energyValues: [] }), fine)
  assert.equal(low.kind, 'reduce')
  assert.match(low.reason, /2 of the 6 workouts/)

  const fresh = summarise({ plannedPerWeek: 5, windowDays: 3, completedSessions: 2, rpeValues: [], energyValues: [] })
  assert.equal(fresh.expectedSessions, null)
  assert.notEqual(proposeAdjustment(fresh, fine).kind, 'reduce')
})

test('overreaching (logged effort above 8) suggests a lighter week; two sets are not a measurement', () => {
  const hard = proposeAdjustment(summarise({ plannedPerWeek: 4, windowDays: 14, completedSessions: 8, rpeValues: [9, 9, 8.5, 9.5], energyValues: [] }), fine)
  assert.equal(hard.kind, 'deload')
  assert.equal(hard.shouldDeload, true)
  assert.match(hard.reason, /9\.0\/10 over 4 sets/)

  const thin = summarise({ plannedPerWeek: 4, windowDays: 14, completedSessions: 8, rpeValues: [10, 10], energyValues: [] })
  assert.equal(thin.averageRPE, null)
  assert.notEqual(proposeAdjustment(thin, fine).kind, 'deload')
})

test('pain always leads, even with no history, and comes with care advice but no diagnosis', () => {
  const p = proposeAdjustment(summarise({ plannedPerWeek: 3, windowDays: 14, completedSessions: 6, rpeValues: [5, 5, 5], energyValues: [] }), { ...fine, hadPainOrDiscomfort: true })
  assert.equal(p.kind, 'ease_off')
  assert.ok(p.volumeChange < 0)
  assert.match(p.careAdvice!, /doctor or physiotherapist/)
  assert.match(p.careAdvice!, /numbness/)
  assert.doesNotMatch(`${p.reason} ${p.careAdvice}`, /tendon|strain|sprain|injur(y|ed) is|you have/i)
  assert.equal(proposeAdjustment(summarise({ plannedPerWeek: null, windowDays: 14, completedSessions: 0, rpeValues: [], energyValues: [] }), { ...fine, hadPainOrDiscomfort: true }).kind, 'ease_off')
})

const plan = () => ({
  weeks: [1, 2].map((weekNumber) => ({
    weekNumber,
    days: ['A', 'B', 'C'].map((name, i) => ({
      dayNumber: i + 1,
      dayName: `Week ${weekNumber} ${name}`,
      exercises: [
        { exerciseId: `${name}1`, exerciseName: `${name} lift`, sets: 4, reps: '6-8', restSeconds: 120 },
        { exerciseId: `${name}2`, exerciseName: `${name} accessory`, sets: 2, reps: '10-12', restSeconds: 60 },
      ],
    })),
  })),
})

test('applying changes only the next week of workouts from where the person is, and never below 1 set', () => {
  const before = plan()
  const { planData, changes, workouts } = applyProposal(before, { volumeChange: -0.4, intensityChange: 'reduce' }, 2, 3)
  assert.equal(workouts, 3)
  assert.deepEqual(before, plan(), 'input is not changed')
  const days = planData.weeks.flatMap((w) => w.days)
  // Position 2 is week 1 day C; the next three are 1C, 2A, 2B.
  assert.deepEqual(days.map((d) => d.exercises[0].sets), [4, 4, 2, 2, 2, 4])
  assert.deepEqual(days.map((d) => d.exercises[1].sets), [2, 2, 1, 1, 1, 2])
  assert.equal(changes.length, 6)
  assert.match(days[2].exercises[0].notes!, /reps in reserve/)
  assert.equal(days[0].exercises[0].notes, undefined)

  const up = applyProposal(plan(), { volumeChange: 0.05, intensityChange: 'increase' }, 5, 3)
  const upDays = up.planData.weeks.flatMap((w) => w.days)
  // Wraps from the last workout to the first: 2C, 1A, 1B get one extra set on the first exercise.
  assert.deepEqual(upDays.map((d) => d.exercises[0].sets), [5, 5, 4, 4, 4, 5])
  assert.deepEqual(upDays.map((d) => d.exercises[1].sets), [2, 2, 2, 2, 2, 2])
})

async function personWithPlan(completed: number) {
  const { id: userId } = await createUser()
  const [p] = await db
    .insert(workoutPlans)
    .values({ userId, name: 'Three days', durationWeeks: 2, planData: plan() as never, isActive: true, createdAt: new Date(Date.now() - 30 * DAY) })
    .returning()
  for (let i = 0; i < completed; i++) {
    const at = new Date(Date.now() - (i * 2 + 1) * DAY)
    await db.insert(workoutSessions).values({ userId, planId: p.id, dayName: 'A', duration: 40, status: 'completed', startedAt: at, completedAt: at })
  }
  return { userId, planId: p.id }
}

const send = async (userId: string, body = fine) => (await checkin(await request('/api/feedback/weekly-checkin', { userId, body }))).json()
const choose = async (userId: string, id: string, decision: string) => {
  const res = await decide(await request(`/api/feedback/weekly-checkin/${id}`, { userId, body: { decision } }), ctx(id))
  return { status: res.status, body: await res.json() }
}
const planOf = async (planId: string) => (await db.select().from(workoutPlans).where(eq(workoutPlans.id, planId)))[0].planData as ReturnType<typeof plan>

test('a check-in proposes; the plan changes only when the person applies it, and only once', async () => {
  const { userId, planId } = await personWithPlan(6)
  const res = await send(userId, { ...fine, hadPainOrDiscomfort: true })
  assert.equal(res.adjustments.status, 'proposed')
  assert.match(res.message, /stays as it is unless you apply it/)
  assert.match(res.careAdvice, /physiotherapist/)
  assert.equal(res.proposal.workouts, 3)
  assert.ok(res.proposal.changes.length > 0)
  assert.deepEqual(await planOf(planId), plan(), 'nothing changed yet')

  // Someone else cannot act on it.
  const stranger = await createUser()
  assert.equal((await choose(stranger.id, res.checkinId, 'accept')).status, 404)

  const applied = await choose(userId, res.checkinId, 'accept')
  assert.equal(applied.status, 200)
  assert.equal(applied.body.adjustments.status, 'accepted')
  const after1 = await planOf(planId)
  // 6 workouts done on a 6-workout plan: the next three are week 1 again.
  assert.deepEqual(after1.weeks[0].days.map((d) => d.exercises[0].sets), [3, 3, 3])
  assert.deepEqual(after1.weeks[1].days.map((d) => d.exercises[0].sets), [4, 4, 4])

  assert.equal((await choose(userId, res.checkinId, 'accept')).status, 409)
  // Saving the check-in again the same week does not reopen or re-apply it.
  const again = await send(userId, { ...fine, hadPainOrDiscomfort: true })
  assert.equal(again.adjustments.status, 'accepted')
  assert.equal(again.proposal, null)
  assert.deepEqual(await planOf(planId), after1)
})

test('keeping the plan records the choice and leaves the plan alone', async () => {
  const { userId, planId } = await personWithPlan(2)
  const res = await send(userId)
  assert.equal(res.adjustments.kind, 'reduce') // 2 of 6
  // Stored with what it would change, so the suggestion can still be decided on after a reload.
  assert.equal(res.adjustments.preview.workouts, 3)
  assert.deepEqual(res.adjustments.preview.changes, res.proposal.changes)
  const kept = await choose(userId, res.checkinId, 'dismiss')
  assert.equal(kept.status, 200)
  assert.equal(kept.body.adjustments.status, 'dismissed')
  assert.deepEqual(await planOf(planId), plan())
  const [row] = await db.select().from(weeklyCheckins).where(eq(weeklyCheckins.id, res.checkinId))
  assert.equal(row.adjustments?.status, 'dismissed')
  assert.equal(row.performanceData?.expectedSessions, 6)
})

test('without history or a plan, the check-in gives information and nothing to apply', async () => {
  const { id: userId } = await createUser()
  const res = await send(userId)
  assert.equal(res.adjustments.kind, 'not_enough_data')
  assert.equal(res.adjustments.status, 'info')
  assert.equal(res.proposal, null)
  assert.equal(res.performanceData.completionRate, null)
  assert.equal((await choose(userId, res.checkinId, 'accept')).status, 409)

  const pain = await send(userId, { ...fine, hadPainOrDiscomfort: true })
  assert.equal(pain.adjustments.status, 'info')
  assert.match(pain.message, /Start a plan/)
  assert.match(pain.careAdvice, /doctor/)

  const bad = await checkin(await request('/api/feedback/weekly-checkin', { userId, body: { ...fine, planEasyToFollow: 9 } }))
  assert.equal(bad.status, 400)
})
