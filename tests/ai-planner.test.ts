// AI planner quality (AI-10): the exercises offered to the AI are ranked by fit across every
// movement pattern rather than cut alphabetically, and saved AI plans hold every week, with the
// progression computed in code.
import './env'
import './ai-env'
import { createUser, noContext, request } from './helpers'
import { fakeModel, startFakeModel, stopFakeModel } from './fake-model'
import { seedCatalog } from './seed-catalog'
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { client } from '@/db'
import { allSeedExercises } from '@/db/seed-data'
import { grantPremiumAccess } from '@/lib/entitlements'
import { rankShortlist } from '@/lib/planner/shortlist'
import { POST as aiGenerate } from '@/app/api/planner/ai-generate/route'

before(startFakeModel)
after(async () => {
  await stopFakeModel()
  await client.end()
})

const catalogue = allSeedExercises.map((e: any) => ({
  id: e.slug as string,
  name: e.name as string,
  category: e.category as string,
  difficulty: e.difficulty as string,
  equipment: e.equipment as string[],
  movementPattern: (e.movementPattern ?? []) as string[],
}))

test('the shortlist covers every movement pattern and the whole alphabet, not the first 90 names', () => {
  const list = rankShortlist(catalogue, { experienceLevel: 'beginner', equipment: ['dumbbell'], seed: 'person-a', limit: 90 })
  assert.equal(list.length, 90)
  const patterns = new Set(catalogue.map((e) => e.movementPattern[0] || e.category))
  const offered = new Set(list.map((e) => e.movementPattern[0] || e.category))
  assert.deepEqual([...offered].sort(), [...patterns].sort())

  const firstNinetyByName = new Set([...catalogue].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 90).map((e) => e.id))
  const beyond = list.filter((e) => !firstNinetyByName.has(e.id)).length
  assert.ok(beyond > 45, `${beyond} of 90 come from past the first 90 names`)

  // A beginner is offered mostly beginner work.
  assert.ok(list.filter((e) => e.difficulty === 'beginner').length > list.length / 2)
})

test('the shortlist is the same for the same person and differs between people', () => {
  const opts = { experienceLevel: 'intermediate', equipment: ['barbell'], limit: 60 }
  const a1 = rankShortlist(catalogue, { ...opts, seed: 'a' }).map((e) => e.id)
  const a2 = rankShortlist(catalogue, { ...opts, seed: 'a' }).map((e) => e.id)
  const b = rankShortlist(catalogue, { ...opts, seed: 'b' }).map((e) => e.id)
  assert.deepEqual(a1, a2)
  assert.notDeepEqual(a1, b)
})

const slot = (category: string, movementPattern: string[], notes: string) => ({ category, movementPattern, sets: 3, reps: '8-10', restSeconds: 90, notes })
const template = {
  planName: 'Three-day strength',
  durationWeeks: 6,
  description: 'Full body three times a week',
  weeklyStructure: ['Day 1', 'Day 2', 'Day 3'].map((day) => ({
    day,
    focus: 'Full body',
    exercises: [slot('mobility', [], 'Easy warm-up'), slot('strength', ['squat'], 'RPE 7'), slot('strength', ['push'], 'RPE 7'), slot('strength', ['pull'], 'RPE 7')],
    totalDurationMinutes: 45,
  })),
}

test('a saved AI plan holds every week, progressing in code, with the AI notes kept', async () => {
  await seedCatalog()
  const user = await createUser({ experienceLevel: 'beginner', goals: ['muscle_gain'] })
  await grantPremiumAccess({ userId: user.id, planType: 'premium', source: 'test', endsAt: new Date(Date.now() + 30 * 86_400_000) })
  fakeModel.reply = { kind: 'text', content: JSON.stringify(template) }

  const body = { goal: 'muscle_gain', experienceLevel: 'beginner', daysPerWeek: 3, duration: 45, availableEquipment: ['dumbbell', 'none'], preferredLocation: 'gym', medicalConditions: ['none'] }
  const res = await aiGenerate(await request('/api/planner/ai-generate', { userId: user.id, body }), noContext)
  assert.equal(res.status, 201)
  const { plan } = await res.json()
  assert.equal(plan.durationWeeks, 6)
  const weeks = plan.planData.weeks
  assert.equal(weeks.length, 6)
  assert.deepEqual(weeks.map((w: any) => w.weekNumber), [1, 2, 3, 4, 5, 6])

  const squat = (w: number) => weeks[w - 1].days[0].exercises.find((e: any) => /RPE 7/.test(e.notes))
  assert.equal(squat(1).reps, '8-10')
  assert.equal(squat(2).reps, '9-11')
  assert.equal(squat(4).sets, squat(1).sets + 1)
  assert.match(squat(1).notes, /^RPE 7 Week 1:/)
  // Every week uses the same exercises; only the load changes.
  assert.deepEqual(weeks[5].days[0].exercises.map((e: any) => e.exerciseId), weeks[0].days[0].exercises.map((e: any) => e.exerciseId))
})
