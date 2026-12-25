// Recovery status (AI-09): pain and warning signs lead, and there is no score without data.
import { createUser, request } from './helpers'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { client, db } from '@/db'
import { workoutSessions } from '@/db/schema'
import { assessRecovery, type RecoveryInput } from '@/lib/recovery/assess'
import { GET as score } from '@/app/api/recovery/score/route'
import { POST as logPain } from '@/app/api/recovery/pain/route'

after(() => client.end())

const now = new Date('2026-12-25T12:00:00Z')
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000)
const base = (over: Partial<RecoveryInput> = {}): RecoveryInput => ({ now, sessions: [], rpe: [], pain: [], soreness: [], sleepHours: null, ...over })
const easyWeek = [1, 3, 5].map((d) => ({ completedAt: daysAgo(d), duration: 40, energyLevel: 7, difficulty: 'moderate' }))

test('a new person gets "not enough data", not 100 "excellent"', () => {
  const r = assessRecovery(base())
  assert.equal(r.recoveryScore, null)
  assert.equal(r.status, 'not_enough_data')
  assert.doesNotMatch(r.recommendations.join(' '), /increase|intensity/i)
})

test('a warning sign means "get checked", with no score, whatever the training looks like', () => {
  for (const flag of ['numbness_tingling', 'swelling', 'chest_pain']) {
    const r = assessRecovery(base({ sessions: easyWeek, pain: [{ recordedAt: daysAgo(2), joints: { knee: 2 }, redFlags: [flag] }] }))
    assert.equal(r.recoveryScore, null)
    assert.equal(r.status, 'see_professional')
    assert.match(r.careAdvice!, flag === 'chest_pain' ? /112/ : /doctor or physiotherapist/)
  }
})

test('knee pain 10/10 caps the score and leads, instead of staying at 100', () => {
  const fine = assessRecovery(base({ sessions: easyWeek }))
  assert.ok(fine.recoveryScore! >= 60)
  const r = assessRecovery(base({ sessions: easyWeek, pain: [{ recordedAt: daysAgo(1), joints: { knee: 10 }, redFlags: [] }] }))
  assert.equal(r.status, 'pain')
  assert.ok(r.recoveryScore! <= 30)
  assert.equal(r.factors[0].factor, 'Strong pain logged')
  assert.match(r.factors[0].value, /knee 10\/10/)
  assert.match(r.careAdvice!, /Rest the area/)
})

test('moderate pain keeps the score below "good"; pain older than 3 days no longer caps it', () => {
  const r = assessRecovery(base({ sessions: easyWeek, pain: [{ recordedAt: daysAgo(1), joints: { lower_back: 5 }, redFlags: [] }] }))
  assert.ok(r.recoveryScore! <= 59)
  assert.match(r.recommendations.join(' '), /lower back/)
  const old = assessRecovery(base({ sessions: easyWeek, pain: [{ recordedAt: daysAgo(5), joints: { lower_back: 5 }, redFlags: [] }] }))
  assert.ok(old.recoveryScore! >= 60)
})

test('difficulty stored as text counts, and good recovery never says "increase intensity"', () => {
  const hard = [0.5, 1, 2, 3, 4].map((d) => ({ completedAt: daysAgo(d), duration: 60, energyLevel: null, difficulty: 'hard' }))
  const r = assessRecovery(base({ sessions: hard }))
  assert.ok(r.factors.some((f) => f.factor === 'Mostly hard workouts'))
  const fine = assessRecovery(base({ sessions: easyWeek, sleepHours: 8 }))
  assert.doesNotMatch(fine.recommendations.join(' '), /increase/i)
})

test('rest days are counted by training day, so two sessions on one day are one day', () => {
  const twice = [{ completedAt: daysAgo(1), duration: 30, energyLevel: null, difficulty: null }, { completedAt: new Date(daysAgo(1).getTime() + 3600_000), duration: 30, energyLevel: null, difficulty: null }]
  assert.equal(assessRecovery(base({ sessions: twice })).summary.restDaysThisWeek, 6)
})

test('the endpoints: no data, then pain with numbness gives care advice and no score', async () => {
  const { id: userId } = await createUser()
  const first = await (await score(await request('/api/recovery/score', { userId }))).json()
  assert.equal(first.status, 'not_enough_data')
  assert.equal(first.recoveryScore, null)

  const at = new Date(Date.now() - 86_400_000)
  await db.insert(workoutSessions).values({ userId, dayName: 'A', duration: 40, status: 'completed', startedAt: at, completedAt: at, difficulty: 'moderate' })
  const saved = await logPain(await request('/api/recovery/pain', { userId, body: { joints: { knee: 10 }, redFlags: ['numbness_tingling'] } }))
  assert.equal(saved.status, 201)
  assert.match((await saved.json()).careAdvice, /doctor or physiotherapist/)

  const after = await (await score(await request('/api/recovery/score', { userId }))).json()
  assert.equal(after.status, 'see_professional')
  assert.equal(after.recoveryScore, null)
  assert.match(after.careAdvice, /numbness or tingling/)
})
