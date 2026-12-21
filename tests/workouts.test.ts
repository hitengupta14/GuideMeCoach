import { createUser, request } from './helpers'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { client, db } from '@/db'
import { exercises, workoutLogs, workoutPlans, workoutSessions, workoutSets } from '@/db/schema'
import { POST as startSession } from '@/app/api/workouts/sessions/route'
import { PUT as finishSession } from '@/app/api/workouts/sessions/[id]/route'
import { POST as saveSet } from '@/app/api/workouts/sets/route'
import { POST as saveLog } from '@/app/api/workouts/logs/route'
import { GET as streak } from '@/app/api/analytics/streak/route'
import { GET as today } from '@/app/api/today/route'

after(() => client.end())

const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const start = async (userId: string, body: Record<string, unknown> = {}) =>
  (await startSession(await request('/api/workouts/sessions', { userId, body: { dayName: 'Day 1', ...body } }))).json()
const streakOf = async (userId: string) => (await (await streak(await request('/api/analytics/streak', { userId }))).json()).currentStreak

test('opening a workout does not count until it is finished (WRK-02)', async () => {
  const { id: userId } = await createUser()

  const session = await start(userId)
  assert.equal(session.status, 'in_progress')
  assert.equal(session.completedAt, null)
  assert.equal(await streakOf(userId), 0)

  const res = await finishSession(await request(`/api/workouts/sessions/${session.id}`, { userId, method: 'PUT', body: { duration: 42 } }), ctx(session.id))
  assert.equal(res.status, 200)
  const done = await res.json()
  assert.deepEqual([done.status, done.duration], ['completed', 42])
  assert.ok(done.completedAt)
  assert.equal(await streakOf(userId), 1)
})

test('a discarded workout never counts, and bad finish values are refused', async () => {
  const { id: userId } = await createUser()
  const session = await start(userId)

  for (const body of [{ duration: -5 }, { duration: 99999 }, { completedAt: 'not a date' }, { completedAt: new Date(Date.now() + 86_400_000).toISOString() }, { status: 'deleted' }]) {
    const res = await finishSession(await request(`/api/workouts/sessions/${session.id}`, { userId, method: 'PUT', body }), ctx(session.id))
    assert.equal(res.status, 400, JSON.stringify(body))
  }

  const res = await finishSession(await request(`/api/workouts/sessions/${session.id}`, { userId, method: 'PUT', body: { status: 'abandoned' } }), ctx(session.id))
  assert.equal((await res.json()).status, 'abandoned')
  assert.equal(await streakOf(userId), 0)
})

test('an offline finish keeps its real time, and someone else cannot finish your workout', async () => {
  const { id: userId } = await createUser()
  const { id: otherId } = await createUser()
  const session = await start(userId)

  const other = await finishSession(await request(`/api/workouts/sessions/${session.id}`, { userId: otherId, method: 'PUT', body: { duration: 10 } }), ctx(session.id))
  assert.equal(other.status, 404)

  const when = new Date(Date.now() - 3 * 3_600_000)
  await finishSession(await request(`/api/workouts/sessions/${session.id}`, { userId, method: 'PUT', body: { duration: 30, completedAt: when.toISOString() } }), ctx(session.id))
  const [row] = await db.select().from(workoutSessions).where(eq(workoutSessions.id, session.id))
  // Stored to the second.
  assert.equal(Math.floor(row.completedAt!.getTime() / 1000), Math.floor(when.getTime() / 1000))
})

test("today's next session moves on only after a finished workout", async () => {
  const { id: userId } = await createUser()
  const day = (dayNumber: number, dayName: string) => ({ dayNumber, dayName, focusMuscles: [], exercises: [] })
  const [plan] = await db
    .insert(workoutPlans)
    .values({
      userId,
      name: 'Two days',
      durationWeeks: 1,
      isActive: true,
      planData: { weeks: [{ weekNumber: 1, days: [day(1, 'Upper'), day(2, 'Lower')] }] } as any,
    })
    .returning()
  const next = async () => (await (await today(await request('/api/today', { userId }))).json()).nextWorkout?.dayName

  assert.equal(await next(), 'Upper')
  const session = await start(userId, { planId: plan.id, dayName: 'Upper' })
  assert.equal(await next(), 'Upper', 'opening the session must not skip the day')

  const [exercise] = await db
    .insert(exercises)
    .values({ name: `Row ${randomUUID()}`, slug: randomUUID(), category: 'strength', difficulty: 'beginner', equipment: ['none'], location: 'both', description: 'Test', stepByStep: [] })
    .returning()
  await saveSet(await request('/api/workouts/sets', { userId, body: { sessionId: session.id, exerciseId: exercise.id, setNumber: 1, completedReps: 10, weight: 40 } }))
  await finishSession(await request(`/api/workouts/sessions/${session.id}`, { userId, method: 'PUT', body: { duration: 35 } }), ctx(session.id))
  assert.equal(await next(), 'Lower')
})

test('workout suggestions wait for real history instead of advising from defaults', async () => {
  const { GET: adaptive } = await import('@/app/api/workouts/adaptive-recommendations/route')
  const { id: userId } = await createUser()
  const suggestions = async () => (await adaptive(await request('/api/workouts/adaptive-recommendations', { userId }), ctx(''))).json()

  const empty = await suggestions()
  assert.equal(empty.recommendations, null)
  assert.equal(empty.needsMoreWorkouts, true)
  assert.equal(empty.stats.totalWorkouts, 0)

  for (let i = 0; i < 3; i++) {
    const session = await start(userId)
    await finishSession(await request(`/api/workouts/sessions/${session.id}`, { userId, method: 'PUT', body: { duration: 30 } }), ctx(session.id))
  }
  const enough = await suggestions()
  assert.ok(enough.recommendations)
  // No effort (RPE) was logged, so there is nothing to base an intensity change on.
  assert.equal(enough.recommendations.intensityAdjustment.recommended, 'Keep your current intensity')
})

test('premium insights say there is nothing to analyse instead of showing stock advice', async () => {
  const { GET: insights } = await import('@/app/api/analytics/ai-insights/route')
  const { grantPremiumAccess } = await import('@/lib/entitlements')
  const { id: userId } = await createUser()
  await grantPremiumAccess({ userId, planType: 'premium', source: 'test', endsAt: new Date(Date.now() + 30 * 86_400_000) })

  const body = await (await insights(await request('/api/analytics/ai-insights?weeks=4', { userId }), ctx(''))).json()
  assert.equal(body.insights, null)
  assert.equal(body.needsMoreWorkouts, true)
  assert.equal(body.stats.totalWorkouts, 0)
})

test('Today shows a workout left open, until it is finished', async () => {
  const { id: userId } = await createUser()
  const open = async () => (await (await today(await request('/api/today', { userId }))).json()).openWorkout

  assert.equal(await open(), null)
  const session = await start(userId, { dayName: 'Push' })
  const [exercise] = await db
    .insert(exercises)
    .values({ name: `Open ${randomUUID()}`, slug: randomUUID(), category: 'strength', difficulty: 'beginner', equipment: ['none'], location: 'both', description: 'Test', stepByStep: [] })
    .returning()
  await saveSet(await request('/api/workouts/sets', { userId, body: { sessionId: session.id, exerciseId: exercise.id, setNumber: 1, completedReps: 8 } }))

  const shown = await open()
  assert.deepEqual([shown.id, shown.dayName, shown.setsLogged], [session.id, 'Push', 1])
  assert.ok(shown.lastSetAt)

  await finishSession(await request(`/api/workouts/sessions/${session.id}`, { userId, method: 'PUT', body: { duration: 20, completedAt: shown.lastSetAt } }), ctx(session.id))
  assert.equal(await open(), null)
  assert.equal(await streakOf(userId), 1)
})

test('a phone upload sent twice makes one workout, not two (WRK-03)', async () => {
  const { id: userId } = await createUser()
  const id = randomUUID()
  const [exercise] = await db
    .insert(exercises)
    .values({ name: `Queue ${randomUUID()}`, slug: randomUUID(), category: 'strength', difficulty: 'beginner', equipment: ['none'], location: 'both', description: 'Test', stepByStep: [] })
    .returning()

  // The offline queue retries the whole upload after a failure, with the same session id.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const session = await start(userId, { id, dayName: 'Pull' })
    assert.equal(session.id, id)
    await saveLog(await request('/api/workouts/logs', { userId, body: { userId, sessionId: id, exerciseId: exercise.id, plannedSets: 1, completedSets: 1, completedReps: 6, weight: 40 } }))
    await saveSet(await request('/api/workouts/sets', { userId, body: { sessionId: id, exerciseId: exercise.id, setNumber: 1, completedReps: 6, weight: 40 } }))
    await finishSession(await request(`/api/workouts/sessions/${id}`, { userId, method: 'PUT', body: { duration: 30 } }), ctx(id))
  }

  assert.equal((await db.select().from(workoutSessions).where(eq(workoutSessions.userId, userId))).length, 1)
  assert.equal((await db.select().from(workoutLogs).where(eq(workoutLogs.sessionId, id))).length, 1)
  assert.equal((await db.select().from(workoutSets).where(eq(workoutSets.sessionId, id))).length, 1)
  assert.equal(await streakOf(userId), 1)

  // Someone else cannot attach to that session by sending its id.
  const { id: otherId } = await createUser()
  const res = await startSession(await request('/api/workouts/sessions', { userId: otherId, body: { id, dayName: 'Pull' } }))
  assert.notEqual(res.status, 201)
})
