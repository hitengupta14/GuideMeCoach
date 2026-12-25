// Fixes from the end-to-end QA pass (25 December 2026): chat order, separate rate-limit counts,
// conversations newest first, and Today's advice after a warning sign or strong pain.
import { createUser, request } from './helpers'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { asc, eq } from 'drizzle-orm'
import { client, db } from '@/db'
import { chatConversations, chatMessages, painEntries } from '@/db/schema'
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
