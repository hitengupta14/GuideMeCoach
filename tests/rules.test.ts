import './env'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { filterByMedicalConditions } from '@/lib/planner/filters'
import { PLANNER_CONDITIONS } from '@/lib/planner/conditions'
import { MEDICAL_CONDITIONS } from '@/lib/planner/config'
import { hasHealthReport, isPlanRestricted, normalizeConditions } from '@/lib/planner/safety'
import { scrubEvent } from '@/lib/sentry-scrub'

const root = path.join(__dirname, '..')

test('every condition a form can send is recognised', () => {
  for (const id of [...PLANNER_CONDITIONS.map((c) => c.id), ...Object.keys(MEDICAL_CONDITIONS)]) {
    assert.deepEqual(normalizeConditions([id]), [id])
  }
  assert.deepEqual(normalizeConditions(['Knee Pain']), ['knee_pain'])
  assert.deepEqual(normalizeConditions(['slipped disc']), ['other'])
  assert.deepEqual(normalizeConditions(['None', '', 'vegan', null]), [])
})

test('an exercise without safety data is never treated as safe', () => {
  const ex = (notRecommendedFor?: string[], safeFor?: string[]) =>
    ({ id: 'x', medicalFlags: notRecommendedFor ? { notRecommendedFor, safeFor } : null }) as any
  const safe = (e: any, conditions: string[]) => filterByMedicalConditions([e], conditions).safe.length === 1
  assert.equal(safe(ex(), ['knee_pain']), false)
  assert.equal(safe(ex([], []), ['knee_pain']), false)
  assert.equal(safe(ex([], ['knee_pain']), ['knee_pain']), true)
  assert.equal(safe(ex([], ['knee_pain']), ['knee_pain', 'neck_pain']), false)
  assert.equal(safe(ex(['knee_pain'], ['knee_pain']), ['knee_pain']), false)
  assert.equal(safe(ex([], ['other']), ['something unknown']), false)
  assert.equal(safe(ex(), []), true)
})

test('any kind of health report pauses plans until review is switched on', () => {
  assert.equal(hasHealthReport({}), false)
  assert.equal(hasHealthReport({ exclusions: [false, null] }), false)
  assert.equal(hasHealthReport({ exclusions: [true] }), true)
  assert.equal(hasHealthReport({ affectedJoints: ['knee'] }), true)
  assert.equal(isPlanRestricted({ painAreas: ['wrist'] }), true)
})

test('error reports carry no personal or health data', () => {
  const event: any = scrubEvent({
    request: { url: 'https://x.test/reset?token=abc', cookies: { session: 's' }, data: 'knee pain', headers: { a: 'b' } },
    user: { email: 'a@b.com' },
    contexts: { custom: { requestId: 'r1', conditions: ['knee_pain'], userId: 'u1' } },
    exception: { values: [{ value: 'bad row for a@b.com' }] },
    breadcrumbs: [{ category: 'console', message: 'knee pain' }, { category: 'fetch', data: { url: '/api?q=knee' } }],
  } as any)
  const text = JSON.stringify(event)
  for (const secret of ['token', 'knee', 'a@b.com', 'session', 'u1']) assert.ok(!text.includes(secret), secret)
  assert.ok(text.includes('r1'))
})

test('the apps do not advertise features that do not exist', () => {
  const banned = /start free trial|7[- ]days? (free )?trial|7 days free|renews in|medical-safe|100%<\/div>|video demos|auto-?renews/i
  const files = ['src/app', 'src/components', 'src/lib', 'mobile/src'].flatMap((dir) =>
    (readdirSync(path.join(root, dir), { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => path.join(dir, f))
  )
  assert.ok(files.length > 200)
  assert.deepEqual(files.filter((f) => banned.test(readFileSync(path.join(root, f), 'utf8'))), [])
})
