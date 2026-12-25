#!/usr/bin/env node
/**
 * Performance check with a large account (Stage 8 exit check).
 *
 * Seeds one person with about three years of training into a LOCAL database, then times the
 * main API calls against a running server and checks them against the budgets in
 * docs/audit/PERFORMANCE_AUDIT.md (lists of 50 items or fewer; fast responses).
 *
 *   DATABASE_URL=postgresql://...@127.0.0.1/... JWT_SECRET=... \
 *     node scripts/perf-large-account.mjs http://localhost:3000
 *
 * Refuses any database that is not on this machine, so it can never write to production.
 * Each run adds a new test person (email perf.<time>@example.test).
 */
import postgres from 'postgres'
import { SignJWT } from 'jose'

const base = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '')
const url = process.env.DATABASE_URL || ''
const host = (() => {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
})()
if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
  console.error('Refusing to run: DATABASE_URL must point at a database on this machine.')
  process.exit(2)
}
if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is required to sign in as the test person.')
  process.exit(2)
}

const SESSIONS = 1000
const EXERCISES_PER_SESSION = 6
const SETS_PER_EXERCISE = 4
const MESSAGES = 2000
const DAY = 86_400_000

const sql = postgres(url, { max: 4 })
const now = Date.now()

// ---- Seed ---------------------------------------------------------------------------------------
const [user] = await sql`insert into users ${sql({ name: 'Perf Tester', email: `perf.${now}@example.test`, email_verified: true, status: 'active', age: 32, height: 175, weight: 78, gender: 'male', experience_level: 'advanced', time_availability: 60, preferred_location: 'gym' })} returning id`
await sql`update users set goals='["muscle_gain"]', available_equipment='["barbell","dumbbell"]', medical_conditions='["none"]' where id=${user.id}`

const exercises = await sql`select id from exercises order by name limit 30`
if (!exercises.length) {
  console.error('The database has no exercises. Run the exercise seed first.')
  process.exit(2)
}
const perSession = Math.min(EXERCISES_PER_SESSION, exercises.length)

const started = Date.now()
const sessions = Array.from({ length: SESSIONS }, (_, i) => {
  const at = new Date(now - Math.round(i * 1.1 * DAY))
  return { user_id: user.id, day_name: `Day ${i % 4}`, duration: 55, status: 'completed', started_at: at, completed_at: at, created_at: at }
})
const sessionRows = []
for (let i = 0; i < sessions.length; i += 500) sessionRows.push(...(await sql`insert into workout_sessions ${sql(sessions.slice(i, i + 500))} returning id, completed_at`))

const sets = []
sessionRows.forEach((s, i) => {
  for (let e = 0; e < perSession; e++) {
    const exerciseId = exercises[(i + e) % exercises.length].id
    for (let n = 1; n <= SETS_PER_EXERCISE; n++) {
      sets.push({ user_id: user.id, session_id: s.id, exercise_id: exerciseId, set_number: n, completed_reps: 8, weight: 40 + (i % 20), performed_at: s.completed_at, created_at: s.completed_at })
    }
  }
})
for (let i = 0; i < sets.length; i += 2000) await sql`insert into workout_sets ${sql(sets.slice(i, i + 2000))}`

const [conversation] = await sql`insert into chat_conversations ${sql({ user_id: user.id, topic: 'general', title: 'Long chat' })} returning id`
const messages = Array.from({ length: MESSAGES }, (_, i) => ({ conversation_id: conversation.id, user_id: user.id, role: i % 2 ? 'assistant' : 'user', content: `Message ${i}: how should I progress my squat this week?`, created_at: new Date(now - (MESSAGES - i) * 60_000) }))
for (let i = 0; i < messages.length; i += 1000) await sql`insert into chat_messages ${sql(messages.slice(i, i + 1000))}`

const weights = Array.from({ length: 400 }, (_, i) => ({ user_id: user.id, type: 'weight', value: 78 + Math.sin(i / 20), recorded_at: new Date(now - i * 2.5 * DAY) }))
await sql`insert into measurement_entries ${sql(weights)}`
await sql`analyze workout_sessions, workout_sets, chat_messages, measurement_entries`
console.log(`Seeded ${SESSIONS} workouts, ${sets.length} sets, ${MESSAGES} chat messages and ${weights.length} weigh-ins in ${((Date.now() - started) / 1000).toFixed(1)} s.\n`)

// ---- Measure ------------------------------------------------------------------------------------
const token = await new SignJWT({ userId: user.id, email: `perf.${now}@example.test` }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(process.env.JWT_SECRET))
const ENDPOINTS = [
  '/api/today',
  '/api/workouts/sessions',
  '/api/workouts/sessions?paged=1',
  '/api/analytics/workout-history',
  '/api/analytics/streak',
  '/api/analytics/volume',
  '/api/analytics/prs',
  '/api/analytics/monthly-summary',
  '/api/analytics/measurements', // a chart series: one point a day for 180 days, not a paged list
  `/api/chat/messages?conversationId=${conversation.id}`,
  '/api/exercises?limit=20',
]
const BUDGET_MS = 300 // median, local; leaves room for network and a slower database
const MAX_ITEMS = 50
const SERIES = { '/api/analytics/measurements': 180 }

const items = (body) => {
  if (Array.isArray(body)) return body.length
  for (const key of ['items', 'sessions', 'exercises', 'history', 'data']) if (Array.isArray(body?.[key])) return body[key].length
  return null
}

let failed = false
console.log('median   size   items  endpoint')
for (const path of ENDPOINTS) {
  const times = []
  let size = 0
  let count = null
  let status = 0
  for (let i = 0; i < 16; i++) {
    const t = performance.now()
    const res = await fetch(base + path, { headers: { authorization: `Bearer ${token}`, cookie: `session=${token}` } })
    const text = await res.text()
    if (i > 0) times.push(performance.now() - t) // the first call warms up
    status = res.status
    size = text.length
    try {
      count = items(JSON.parse(text))
    } catch {
      count = null
    }
  }
  times.sort((a, b) => a - b)
  const median = times[Math.floor(times.length / 2)]
  const over = status !== 200 || median > BUDGET_MS || (count !== null && count > (SERIES[path] ?? MAX_ITEMS))
  if (over) failed = true
  console.log(`${median.toFixed(0).padStart(5)} ms ${(size / 1024).toFixed(0).padStart(4)} KB ${String(count ?? '-').padStart(6)}  ${path.replace(conversation.id, '<id>')}${status !== 200 ? `  (HTTP ${status})` : ''}${over ? '  OVER' : ''}`)
}
console.log(`\nBudgets: median ${BUDGET_MS} ms or less on this machine, ${MAX_ITEMS} items or fewer per list (180 points for the weight chart).`)
await sql.end()
process.exit(failed ? 1 : 0)
