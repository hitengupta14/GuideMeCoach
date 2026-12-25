// Fixes from the end-to-end QA pass (25 December 2026): chat order, separate rate-limit counts,
// conversations newest first, and Today's advice after a warning sign or strong pain.
import { createUser, request } from './helpers'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { asc, eq } from 'drizzle-orm'
import { client, db } from '@/db'
import { chatConversations, chatMessages, exerciseMuscles, exercises, muscleGroups, painEntries, userMedicalHistory, workoutSessions } from '@/db/schema'
import { saveExchange } from '@/lib/coach/chat'
import { createRateLimiter } from '@/lib/rate-limit'
import { readPainCheckins } from '@/lib/recovery/assess'
import { todayFor } from '@/lib/today'
import { GET as listConversations } from '@/app/api/chat/conversations/route'

after(() => client.end())

test('a saved answer always comes after its question', async () => {
  const user = await createUser()
  const [conversation] = await db.insert(chatConversations).values({ userId: user.id, topic: 'general', title: 'Order' }).returning()
  for (let i = 0; i < 5; i++) await saveExchange(conversation.id, user.id, `Question ${i}`, `Answer ${i}`)
  // The order the message routes read in: time, then id.
  const rows = await db
    .select({ role: chatMessages.role, content: chatMessages.content })
    .from(chatMessages)
    .where(eq(chatMessages.conversationId, conversation.id))
    .orderBy(asc(chatMessages.createdAt), asc(chatMessages.id))
  assert.deepEqual(
    rows.map((r) => r.content),
    [0, 1, 2, 3, 4].flatMap((i) => [`Question ${i}`, `Answer ${i}`])
  )
})

test('two limiters keyed on the same person keep separate counts', async () => {
  const person = randomUUID()
  const hourly = createRateLimiter(60 * 60 * 1000, 2, () => person, 'qa-hourly')
  const perMinute = createRateLimiter(60 * 1000, 2, () => person, 'qa-minute')
  const req = new Request('http://localhost/api/test')
  assert.equal((await hourly(req)).allowed, true)
  assert.equal((await hourly(req)).allowed, true)
  assert.equal((await hourly(req)).allowed, false, 'the hourly limit is reached')
  // Before the fix both shared one row, so this was refused as well.
  assert.equal((await perMinute(req)).allowed, true)
  assert.equal((await perMinute(req)).allowed, true)
  assert.equal((await perMinute(req)).allowed, false)
})

test('conversations are listed newest first', async () => {
  const user = await createUser()
  const old = new Date('2026-12-01T10:00:00Z')
  const recent = new Date('2026-12-20T10:00:00Z')
  await db.insert(chatConversations).values([
    { userId: user.id, topic: 'general', title: 'Old', updatedAt: old },
    { userId: user.id, topic: 'safety', title: 'Recent', updatedAt: recent },
  ])
  const res = await listConversations(await request('/api/chat/conversations', { userId: user.id }))
  const list = (await res.json()) as Array<{ title: string }>
  assert.deepEqual(list.map((c) => c.title), ['Recent', 'Old'])
})

test('pain check-ins: warning signs count for a week, strong pain for three days', () => {
  const now = new Date('2026-12-25T12:00:00Z')
  const ago = (d: number) => new Date(now.getTime() - d * 86_400_000)
  assert.equal(readPainCheckins([], now).careAdvice, null)
  assert.match(readPainCheckins([{ recordedAt: ago(6), joints: {}, redFlags: ['swelling'] }], now).careAdvice!, /doctor or physiotherapist/)
  assert.equal(readPainCheckins([{ recordedAt: ago(8), joints: {}, redFlags: ['swelling'] }], now).careAdvice, null)
  assert.match(readPainCheckins([{ recordedAt: ago(1), joints: { knee: 8 }, redFlags: [] }], now).careAdvice!, /strong pain/i)
  assert.equal(readPainCheckins([{ recordedAt: ago(5), joints: { knee: 8 }, redFlags: [] }], now).careAdvice, null)
  assert.equal(readPainCheckins([{ recordedAt: ago(1), joints: { knee: 4 }, redFlags: [] }], now).careAdvice, null)
})

test('Today carries the advice after a warning sign, and none without one', async () => {
  const user = await createUser()
  assert.equal((await todayFor(user.id)).careAdvice, null)
  await db.insert(painEntries).values({ userId: user.id, joints: { knee: 3 }, redFlags: ['sharp_radiating_pain'] })
  assert.match((await todayFor(user.id)).careAdvice ?? '', /sharp or radiating pain/)
})

test('an admin has every Premium feature without a pass, under a high AI ceiling', async () => {
  const { getPremiumStatus } = await import('@/lib/entitlements')
  const { getPremiumAccessInfo } = await import('@/lib/subscription-status')
  const { reserveQuota, AI_FEATURE_LIMITS } = await import('@/lib/ai-quota')
  const admin = await createUser({ isAdmin: true, adminRole: 'super_admin' })
  const member = await createUser()

  assert.equal((await getPremiumStatus(admin.id)).isPremium, true)
  assert.equal((await getPremiumStatus(member.id)).isPremium, false)
  const access = await getPremiumAccessInfo(admin.id)
  assert.equal(access.hasAccess, true)
  assert.equal(access.isAdmin, true)

  // A paid pass allows 2 AI plans a month; an admin goes past that.
  for (let i = 0; i < AI_FEATURE_LIMITS.paid.planner + 1; i++) {
    const r = await reserveQuota(admin.id, 'planner', true)
    assert.equal(r.allowed, true)
    assert.equal(r.quota.limit, AI_FEATURE_LIMITS.admin.planner)
  }
  assert.equal((await reserveQuota(member.id, 'planner', false)).allowed, false)
})

async function exercise(name: string, values: Partial<typeof exercises.$inferInsert> = {}) {
  const [row] = await db
    .insert(exercises)
    .values({ name, slug: randomUUID(), category: 'strength', difficulty: 'intermediate', equipment: ['dumbbell'], location: 'both', description: 'Test', stepByStep: [], ...values })
    .returning()
  return row
}

test('joint load is worked out from movement, primary muscles and name', async () => {
  const { heavyJointLoad } = await import('@/lib/exercise-joints')
  const load = (name: string, category: string, movementPattern: string[], primaryMuscles: string[]) =>
    heavyJointLoad({ name, category, movementPattern, primaryMuscles }).sort()
  assert.deepEqual(load('Goblet Squat', 'strength', ['squat'], ['quads', 'glutes']), ['hip', 'knee'])
  assert.deepEqual(load('Romanian Deadlift', 'strength', ['hinge'], ['hamstrings']), ['hip', 'knee', 'lower_back'])
  assert.deepEqual(load('Leg Extension', 'strength', ['isolation'], ['quads']), ['knee'])
  assert.deepEqual(load('Dumbbell Lateral Raise', 'strength', ['isolation'], ['side_delts']), ['shoulder'])
  assert.deepEqual(load('Push-Up', 'strength', ['push'], ['chest']), ['elbow', 'shoulder', 'wrist'])
  assert.deepEqual(load('Box Jump', 'cardio', [], []), ['ankle', 'knee'])
  // Gentle drills only count for impact.
  assert.deepEqual(load('Knee Circles', 'mobility', ['squat'], ['quads']), [])
})

test('swap offers similar exercises when none are hand-picked, leaving out loaded joints', async () => {
  const { GET: swapOptions } = await import('@/app/api/workouts/swap-options/route')
  const [muscle] = await db.insert(muscleGroups).values({ name: `m-${randomUUID()}`, displayName: 'Test muscle', bodyPart: 'legs' }).returning()
  const [other] = await db.insert(muscleGroups).values({ name: `m-${randomUUID()}`, displayName: 'Other muscle', bodyPart: 'arms' }).returning()
  const base = await exercise(`Base squat ${randomUUID()}`, { movementPattern: ['squat'] })
  const easier = await exercise(`Easier squat ${randomUUID()}`, { movementPattern: ['squat'], difficulty: 'beginner' })
  const unrelated = await exercise(`Curl ${randomUUID()}`, { movementPattern: ['isolation'] })
  const otherMuscle = await exercise(`Other squat ${randomUUID()}`, { movementPattern: ['squat'] })
  await db.insert(exerciseMuscles).values([
    { exerciseId: base.id, muscleGroupId: muscle.id, role: 'primary' },
    { exerciseId: easier.id, muscleGroupId: muscle.id, role: 'primary' },
    { exerciseId: unrelated.id, muscleGroupId: muscle.id, role: 'primary' },
    { exerciseId: otherMuscle.id, muscleGroupId: other.id, role: 'primary' },
  ])

  const user = await createUser()
  const res = await swapOptions(await request(`/api/workouts/swap-options?exerciseId=${base.id}`, { userId: user.id }))
  const body = await res.json()
  assert.deepEqual(body.options.map((o: any) => [o.alternativeId, o.type]), [[easier.id, 'easier']])

  // Someone with a knee problem is not offered another squat.
  const knee = await createUser()
  await db.insert(userMedicalHistory).values({ userId: knee.id, affectedJoints: ['knee'] })
  const safe = await (await swapOptions(await request(`/api/workouts/swap-options?exerciseId=${base.id}`, { userId: knee.id }))).json()
  assert.deepEqual(safe.options, [])
})

test('opening the same plan day again carries on the unfinished workout', async () => {
  const { POST: startSession } = await import('@/app/api/workouts/sessions/route')
  const user = await createUser()
  const start = async (dayName: string) =>
    (await startSession(await request('/api/workouts/sessions', { userId: user.id, body: { dayName } }))).json()
  const first = await start('Legs')
  const again = await start('Legs')
  assert.equal(again.id, first.id)
  assert.equal(again.resumed, true)
  assert.notEqual((await start('Arms')).id, first.id)

  // A finished workout is never reopened.
  await db.update(workoutSessions).set({ status: 'completed', completedAt: new Date() }).where(eq(workoutSessions.id, first.id))
  assert.notEqual((await start('Legs')).id, first.id)
})
