import { createUser, createWorkout, request } from './helpers'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { client, db } from '@/db'
import { chatConversations, chatMessages, entitlements, exercises, workoutLogs, workoutSessions, workoutSets } from '@/db/schema'
import { GET as sessionsRoute } from '@/app/api/workouts/sessions/route'
import { GET as historyRoute } from '@/app/api/analytics/workout-history/route'
import { GET as messagesRoute } from '@/app/api/chat/messages/route'
import { GET as premiumRoute } from '@/app/api/admin/subscriptions/route'
import { decodeCursor, encodeCursor, pageSize } from '@/lib/pagination'

after(async () => {
  await client.end()
})

const MINUTE = 60_000
const base = Date.parse('2026-01-01T06:00:00Z')

async function manySessions(userId: string, count: number) {
  const rows = Array.from({ length: count }, (_, i) => ({
    userId,
    dayName: `Day ${i}`,
    duration: 30,
    status: 'completed' as const,
    // Two sessions share each timestamp, so ordering must fall back to id without losing rows.
    createdAt: new Date(base + Math.floor(i / 2) * MINUTE),
    completedAt: new Date(base + Math.floor(i / 2) * MINUTE),
  }))
  return db.insert(workoutSessions).values(rows).returning({ id: workoutSessions.id })
}

test('page sizes are capped and cursors survive a round trip', () => {
  assert.equal(pageSize(new URLSearchParams('limit=5000')), 50)
  assert.equal(pageSize(new URLSearchParams('limit=0')), 1)
  assert.equal(pageSize(new URLSearchParams('limit=abc'), 30), 30)
  const id = randomUUID()
  assert.deepEqual(decodeCursor(encodeCursor(new Date(base), id)), { at: new Date(base), id })
  assert.equal(decodeCursor('not-a-cursor'), null)
  assert.equal(decodeCursor(null), undefined)
})

test('workout sessions come 50 at a time, newest first, with every one exactly once across pages', async () => {
  const { id: userId } = await createUser()
  const created = await manySessions(userId, 120)

  // Older clients get a plain array: the newest page.
  const plain = await (await sessionsRoute(await request('/api/workouts/sessions', { userId }))).json()
  assert.ok(Array.isArray(plain))
  assert.equal(plain.length, 50)
  assert.match(plain[0].dayName, /^Day 11[89]$/) // the newest pair shares a timestamp

  const seen: string[] = []
  let cursor: string | null = null
  for (let pageNo = 0; pageNo < 5; pageNo++) {
    const res = await sessionsRoute(await request(`/api/workouts/sessions?paged=1${cursor ? `&cursor=${cursor}` : ''}`, { userId }))
    const page = await res.json()
    seen.push(...page.items.map((s: { id: string }) => s.id))
    for (let i = 1; i < page.items.length; i++) {
      assert.ok(Date.parse(page.items[i - 1].createdAt) >= Date.parse(page.items[i].createdAt))
    }
    cursor = page.nextCursor
    if (!page.hasMore) break
  }
  assert.equal(seen.length, 120)
  assert.equal(new Set(seen).size, 120)
  assert.deepEqual(new Set(seen), new Set(created.map((c) => c.id)))
  assert.equal((await sessionsRoute(await request('/api/workouts/sessions?paged=1&cursor=garbage', { userId }))).status, 400)
})

test('workout history is one page with exercise counts from both logs and sets', async () => {
  const { id: userId } = await createUser()
  const { session, exercise } = await createWorkout(userId)
  const [second] = await db
    .insert(exercises)
    .values({ name: `Ex ${randomUUID()}`, slug: randomUUID(), category: 'strength', difficulty: 'beginner', equipment: ['none'], location: 'both', description: 'Test', stepByStep: [] })
    .returning()
  await db.insert(workoutLogs).values({ userId, sessionId: session.id, exerciseId: exercise.id, sets: 3 } as any)
  await db.insert(workoutSets).values([
    { userId, sessionId: session.id, exerciseId: exercise.id, setNumber: 1, completedReps: 8, weight: 40 },
    { userId, sessionId: session.id, exerciseId: second.id, setNumber: 1, completedReps: 8, weight: 20 },
  ])
  await manySessions(userId, 80)

  const body = await (await historyRoute(await request('/api/analytics/workout-history?limit=500', { userId }))).json()
  assert.equal(body.sessions.length, 50)
  assert.equal(body.hasMore, true)
  assert.equal(body.nextOffset, 50)
  const counted = body.sessions.find((s: { id: string }) => s.id === session.id)
  assert.equal(counted?.exerciseCount, 2) // one exercise logged and set, one only in sets
})

test('chat shows the latest 50 messages oldest first, and earlier pages reach the start', async () => {
  const { id: userId } = await createUser()
  const [conversation] = await db.insert(chatConversations).values({ userId, topic: 'general', title: 'Test' }).returning()
  await db.insert(chatMessages).values(
    Array.from({ length: 120 }, (_, i) => ({ conversationId: conversation.id, userId, role: i % 2 ? 'assistant' : 'user', content: `m${i}`, createdAt: new Date(base + i * MINUTE) }))
  )
  const url = `/api/chat/messages?conversationId=${conversation.id}`
  const plain = await (await messagesRoute(await request(url, { userId }), undefined as any)).json()
  assert.equal(plain.length, 50)
  assert.equal(plain[0].content, 'm70')
  assert.equal(plain[49].content, 'm119')

  const all: string[] = []
  let cursor: string | null = null
  do {
    const page: any = await (await messagesRoute(await request(`${url}&paged=1${cursor ? `&cursor=${cursor}` : ''}`, { userId }), undefined as any)).json()
    all.unshift(...page.items.map((m: { content: string }) => m.content))
    cursor = page.hasMore ? page.nextCursor : null
  } while (cursor)
  assert.deepEqual(all, Array.from({ length: 120 }, (_, i) => `m${i}`))
})

test('the admin Premium list is paged and searched on the server, with counts for everyone', async () => {
  const tag = randomUUID().slice(0, 8)
  const people = await Promise.all(Array.from({ length: 30 }, (_, i) => createUser({ email: `prem-${tag}-${i}@example.test`, name: `Premium ${tag}` })))
  const now = Date.now()
  await db.insert(entitlements).values(
    people.map((p, i) => ({ userId: p.id, feature: 'premium', source: i < 3 ? 'admin_grant' : 'razorpay_webhook', startsAt: new Date(now - MINUTE), endsAt: new Date(now + (i + 1) * 86_400_000) }))
  )
  const { id: adminId } = await createUser({ isAdmin: true, adminRole: 'super_admin' })
  const get = async (q: string) => (await (await premiumRoute(await request(`/api/admin/subscriptions?${q}`, { userId: adminId }), undefined as any)).json()).data

  const first = await get(`search=${tag}&limit=20`)
  assert.equal(first.users.length, 20)
  assert.deepEqual([first.pagination.matching, first.pagination.hasMore], [30, true])
  const second = await get(`search=${tag}&limit=20&page=2`)
  assert.equal(second.users.length, 10)
  assert.equal(new Set([...first.users, ...second.users].map((u: { id: string }) => u.id)).size, 30)
  assert.ok(first.stats.totalPremiumUsers >= 30)
  assert.ok(first.stats.grantedPremiumUsers >= 3)
  // LIKE wildcards in a search are matched literally.
  assert.equal((await get('search=%25')).pagination.matching, 0)
})

test('the main per-person queries can use the new indexes', async () => {
  // Fresh statistics, so the planner's choice does not depend on what earlier tests left behind.
  await db.execute(sql`analyze workout_sessions, workout_sets, chat_messages, ai_usage_logs, payments`)
  const plans = await db.transaction(async (tx) => {
    await tx.execute(sql`set local enable_seqscan = off`)
    const explain = async (q: ReturnType<typeof sql>) => {
      const result: any = await tx.execute(q)
      const rows = Array.isArray(result) ? result : result.rows
      return rows.map((r: Record<string, string>) => Object.values(r)[0]).join('\n')
    }
    const id = randomUUID()
    return [
      await explain(sql`explain select * from workout_sessions where user_id = ${id} order by completed_at desc limit 50`),
      await explain(sql`explain select * from workout_sets where user_id = ${id} and exercise_id = ${id}`),
      await explain(sql`explain select * from chat_messages where conversation_id = ${id} order by created_at desc limit 51`),
      await explain(sql`explain select * from ai_usage_logs where user_id = ${id} and created_at > now() - interval '30 days'`),
      await explain(sql`explain select * from payments where created_at >= now() - interval '30 days'`),
    ]
  })
  // Any of the table's per-person indexes is a good plan; the point is that one exists and is used.
  const expected = [/workout_sessions_user_\w+_idx/, /workout_sets_user_\w+_idx/, /chat_messages_conversation_created_idx/, /ai_usage_logs_(user_)?created_idx/, /payments_created_idx/]
  expected.forEach((pattern, i) => assert.match(plans[i], pattern, plans[i]))
})
