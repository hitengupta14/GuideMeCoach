import { createUser, createWorkout, noContext, request } from './helpers'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { eq } from 'drizzle-orm'
import { client, db } from '@/db'
import { aiUsageQuotas, measurementEntries, userMedicalHistory, users, workoutPlans } from '@/db/schema'
import { checkQuota, reserveQuota } from '@/lib/ai-quota'
import { grantPremiumAccess } from '@/lib/entitlements'
import { GET as getSets, POST as saveSet } from '@/app/api/workouts/sets/route'
import { POST as saveLog } from '@/app/api/workouts/logs/route'
import { POST as aiGenerate } from '@/app/api/planner/ai-generate/route'
import { POST as generate } from '@/app/api/planner/generate/route'
import { POST as safeExercises } from '@/app/api/planner/safe-exercises/route'
import { GET as measurements, POST as saveMeasurements } from '@/app/api/analytics/measurements/route'
import { PUT as updateProfile } from '@/app/api/users/profile/route'
import { GET as profileCompletion } from '@/app/api/engagement/profile-completion/route'
import { POST as analyzeVideo } from '@/app/api/v1/video/[id]/analyze/route'

after(() => client.end())

const grant = (userId: string) =>
  grantPremiumAccess({ userId, planType: 'premium', source: 'test', endsAt: new Date(Date.now() + 30 * 86_400_000) })

test('AI limits follow the plan straight away and keep the used count', async () => {
  const { id } = await createUser()
  assert.equal((await checkQuota(id, 'chat', false)).allowed, false)

  const upgraded = await checkQuota(id, 'chat', true)
  assert.deepEqual([upgraded.allowed, upgraded.limit], [true, 25])
  assert.equal((await reserveQuota(id, 'chat', true)).allowed, true)
  assert.equal((await checkQuota(id, 'chat', true)).remaining, 24)

  const downgraded = await checkQuota(id, 'chat', false)
  assert.deepEqual([downgraded.allowed, downgraded.remaining, downgraded.used], [false, 0, 1])
})

test('decimal weights and effort are saved exactly and returned as numbers', async () => {
  const { id: userId } = await createUser()
  const { session, exercise } = await createWorkout(userId)
  const sets = [[0, 7], [22.5, 7.5], [102.25, 10], ['62.5', null]] as const
  for (const [i, [weight, rpe]] of sets.entries()) {
    const body = { sessionId: session.id, exerciseId: exercise.id, setNumber: i + 1, completedReps: 5, weight, rpe }
    assert.equal((await saveSet(await request('/api/workouts/sets', { userId, body }))).status, 201)
  }
  const saved = await (await getSets(await request(`/api/workouts/sets?sessionId=${session.id}`, { userId }))).json()
  assert.deepEqual(saved.map((s: any) => [s.weight, s.rpe]), [[0, 7], [22.5, 7.5], [102.25, 10], [62.5, null]])

  const log = await saveLog(await request('/api/workouts/logs', { userId, body: { sessionId: session.id, exerciseId: exercise.id, weight: 102.25, rpe: 8.5 } }))
  const row = await log.json()
  assert.deepEqual([log.status, row.weight, row.rpe], [201, 102.25, 8.5])
})

test('body weight keeps its decimals', async () => {
  const { id: userId } = await createUser()
  const saved = await saveMeasurements(await request('/api/analytics/measurements', { userId, body: { weight: 72.5, targetWeight: 68.25 } }))
  assert.equal(saved.status, 200)
  const [user] = await db.select().from(users).where(eq(users.id, userId))
  const [entry] = await db.select().from(measurementEntries).where(eq(measurementEntries.userId, userId))
  assert.deepEqual([user.weight, user.currentWeight, user.targetWeight, entry.value], [72.5, 72.5, 68.3, 72.5])

  const profile = await updateProfile(await request('/api/users/profile', { userId, method: 'PUT', body: { currentWeight: 71.4 } }))
  assert.equal(profile.status, 200)
  const [after] = await db.select().from(users).where(eq(users.id, userId))
  assert.deepEqual([after.weight, after.currentWeight], [71.4, 71.4])
})

test('impossible set values get a clear 400', async () => {
  const { id: userId } = await createUser()
  const { session, exercise } = await createWorkout(userId)
  for (const bad of [{ weight: -5 }, { weight: 'heavy' }, { rpe: 11 }, { completedReps: 2.5 }]) {
    const body = { sessionId: session.id, exerciseId: exercise.id, setNumber: 1, ...bad }
    const res = await saveSet(await request('/api/workouts/sets', { userId, body }))
    assert.equal(res.status, 400, JSON.stringify(bad))
  }
})

const planRequest = { goal: 'muscle_gain', experienceLevel: 'beginner', daysPerWeek: 3, equipment: ['none'] }

test('a reported condition pauses AI plans without using a credit', async () => {
  for (const report of ['profile', 'typed', 'history', 'pain', 'request'] as const) {
    const { id: userId } = await createUser({
      ...(report === 'profile' ? { medicalConditions: ['knee_pain'] } : {}),
      ...(report === 'typed' ? { medicalConditions: ['slipped disc'] } : {}),
      ...(report === 'pain' ? { painAreas: ['knee'] } : {}),
    })
    await grant(userId)
    if (report === 'history') await db.insert(userMedicalHistory).values({ userId, medicalConditions: ['neck_pain'] })
    const body = { ...planRequest, ...(report === 'request' ? { medicalConditions: ['back_pain'] } : {}) }
    const res = await aiGenerate(await request('/api/planner/ai-generate', { userId, body }), noContext)
    assert.equal(res.status, 422, report)
    assert.equal((await res.json()).code, 'MEDICAL_REVIEW_REQUIRED')
    assert.equal((await db.select().from(workoutPlans).where(eq(workoutPlans.userId, userId))).length, 0)
    assert.equal((await db.select().from(aiUsageQuotas).where(eq(aiUsageQuotas.userId, userId))).length, 0)
  }
})

test('a diet choice does not pause plans', async () => {
  const { id: userId } = await createUser({ medicalConditions: ['vegetarian', 'none'] })
  await grant(userId)
  const res = await aiGenerate(await request('/api/planner/ai-generate', { userId, body: planRequest }), noContext)
  // Gets past the safety check: AI is not reachable in tests, so the answer is the standard
  // plan (201) when the exercise library is loaded, or 503 when it is empty.
  assert.ok([201, 503].includes(res.status), String(res.status))
  assert.notEqual((await res.json()).code, 'MEDICAL_REVIEW_REQUIRED')
})

test('planner endpoints need a login and respect saved conditions', async () => {
  const { id: userId } = await createUser({ medicalConditions: ['knee_pain'] })
  for (const handler of [generate, safeExercises]) {
    assert.equal((await handler(await request('/api/planner', { body: {} }))).status, 401)
    assert.equal((await handler(await request('/api/planner', { userId, body: { medicalConditions: [] } }))).status, 422)
  }
})

test('routes that used to rebuild the request answer normally', async () => {
  const { id: userId } = await createUser()
  for (const handler of [measurements, profileCompletion]) {
    assert.equal((await handler(await request('/api/x', { userId }))).status, 200)
  }
})

test('video analysis says it is unavailable instead of inventing a score', async () => {
  const { id: userId } = await createUser()
  const res = await analyzeVideo(await request('/api/v1/video/x/analyze', { userId, body: {} }))
  const body = await res.json()
  assert.equal(res.status, 503)
  assert.equal(body.data, undefined)
})

test('the profile form unlocks the app without a target weight, and its weight reaches the rest of the app', async () => {
  const { id: userId } = await createUser({ name: 'New person', age: null, height: null, weight: null, gender: null, experienceLevel: null, goals: [] })
  const { PUT: updateById } = await import('@/app/api/users/[userId]/profile/route')

  // What the profile form sends: the whole record, with the stale weight still null.
  const form = { name: 'New person', age: 29, height: 172, gender: 'male', experienceLevel: 'beginner', goals: ['strength'], weight: null, currentWeight: 74, targetWeight: null }
  const res = await updateById(await request(`/api/users/${userId}/profile`, { userId, method: 'PUT', body: form }), { params: Promise.resolve({ userId }) })
  assert.equal(res.status, 200)
  assert.match(res.headers.get('set-cookie') ?? '', /profile_complete=1/)

  const [saved] = await db.select({ weight: users.weight, currentWeight: users.currentWeight }).from(users).where(eq(users.id, userId))
  assert.deepEqual(saved, { weight: 74, currentWeight: 74 })

  const completion = await (await profileCompletion(await request('/api/engagement/profile-completion', { userId }))).json()
  assert.equal(completion.completion.isComplete, true)
  assert.equal(completion.completion.completed, 4) // target weight stays on the checklist as a suggestion
})
