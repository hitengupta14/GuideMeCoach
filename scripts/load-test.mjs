#!/usr/bin/env node
/**
 * Local load test (Stage 9). Seeds test people into a LOCAL database, then runs signed-in visitors
 * against a running server for a fixed time and reports throughput, latency percentiles and errors.
 *
 *   DATABASE_URL=postgresql://...@127.0.0.1/... JWT_SECRET=... \
 *     node scripts/load-test.mjs http://localhost:3000 [visitors=50] [seconds=60]
 *
 * One laptop runs both the load and the server, so the numbers are a floor for comparison between
 * releases, not a capacity figure for production. Rate-limit answers (429) are counted apart from
 * errors: every visitor comes from one address, which production limits would not see.
 */
import postgres from 'postgres'
import { SignJWT } from 'jose'

const [base = 'http://localhost:3000', visitorsArg = '50', secondsArg = '60'] = process.argv.slice(2)
const VISITORS = Number(visitorsArg)
const SECONDS = Number(secondsArg)
const url = process.env.DATABASE_URL || ''
const host = (() => { try { return new URL(url).hostname } catch { return '' } })()
if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
  console.error('Refusing to run: DATABASE_URL must point at a database on this machine.')
  process.exit(2)
}
if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is required to sign in as the test people.')
  process.exit(2)
}

// What a signed-in person does most: open Today, look at history and progress, read the coach.
const MIX = [
  ['page /today', '/today', 3],
  ['page /progress', '/progress', 1],
  ['api today', '/api/today', 3],
  ['api sessions', '/api/workouts/sessions', 2],
  ['api history', '/api/analytics/workout-history', 2],
  ['api streak', '/api/analytics/streak', 2],
  ['api volume', '/api/analytics/volume', 1],
  ['api exercises', '/api/exercises?limit=20', 2],
  ['api session', '/api/auth/session', 2],
]
const weighted = MIX.flatMap(([name, path, w]) => Array(w).fill([name, path]))

const sql = postgres(url, { max: 4 })
const run = Date.now()
const exercise = (await sql`select id from exercises order by name limit 6`).map((r) => r.id)
if (!exercise.length) {
  console.error('The database has no exercises. Run npm run db:seed first.')
  process.exit(2)
}
const people = []
for (let p = 0; p < 20; p++) {
  const [u] = await sql`insert into users ${sql({ name: `Load ${p}`, email: `load.${run}.${p}@example.test`, email_verified: true, status: 'active', age: 30, height: 170, weight: 70, gender: 'other', experience_level: 'intermediate', time_availability: 45, preferred_location: 'gym' })} returning id, email`
  const sessions = Array.from({ length: 200 }, (_, i) => {
    const at = new Date(run - (i + 1) * 2 * 86_400_000)
    return { user_id: u.id, day_name: 'Full body', duration: 50, status: 'completed', started_at: at, completed_at: at, created_at: at }
  })
  const rows = await sql`insert into workout_sessions ${sql(sessions)} returning id, completed_at`
  const sets = rows.flatMap((s) => exercise.slice(0, 4).flatMap((e) => [1, 2, 3].map((n) => ({ user_id: u.id, session_id: s.id, exercise_id: e, set_number: n, completed_reps: 8, weight: 50, performed_at: s.completed_at, created_at: s.completed_at }))))
  for (let i = 0; i < sets.length; i += 2000) await sql`insert into workout_sets ${sql(sets.slice(i, i + 2000))}`
  const token = await new SignJWT({ userId: u.id, email: u.email }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('2h').sign(new TextEncoder().encode(process.env.JWT_SECRET))
  people.push(token)
}
await sql`analyze workout_sessions, workout_sets`
await sql.end()
console.log(`Seeded 20 people with 200 workouts each. Running ${VISITORS} visitors for ${SECONDS} s against ${base}\n`)

const stats = new Map()
const record = (name, ms, status) => {
  const s = stats.get(name) ?? { times: [], errors: 0, limited: 0 }
  if (status === 429) s.limited++
  else if (status >= 400 || status === 0) s.errors++
  else s.times.push(ms)
  stats.set(name, s)
}
const end = Date.now() + SECONDS * 1000
await Promise.all(Array.from({ length: VISITORS }, async (_, v) => {
  const token = people[v % people.length]
  while (Date.now() < end) {
    const [name, path] = weighted[Math.floor(Math.random() * weighted.length)]
    const t = performance.now()
    let status = 0
    try {
      const res = await fetch(base + path, { headers: { cookie: `session=${token}; profile_complete=1` }, redirect: 'manual' })
      await res.arrayBuffer()
      status = res.status
    } catch {
      status = 0
    }
    record(name, performance.now() - t, status)
  }
}))

const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : 0)
let total = 0, errors = 0, limited = 0
const all = []
console.log('requests   p50    p95    p99  errors  429s  name')
for (const [name] of MIX) {
  const s = stats.get(name)
  if (!s) continue
  const sorted = s.times.sort((a, b) => a - b)
  all.push(...sorted)
  total += sorted.length + s.errors + s.limited
  errors += s.errors
  limited += s.limited
  console.log(`${String(sorted.length).padStart(8)} ${pct(sorted, 50).toFixed(0).padStart(5)} ${pct(sorted, 95).toFixed(0).padStart(6)} ${pct(sorted, 99).toFixed(0).padStart(6)} ${String(s.errors).padStart(7)} ${String(s.limited).padStart(5)}  ${name}`)
}
all.sort((a, b) => a - b)
console.log(`\n${total} requests in ${SECONDS} s (${(total / SECONDS).toFixed(0)} a second); overall p50 ${pct(all, 50).toFixed(0)} ms, p95 ${pct(all, 95).toFixed(0)} ms, p99 ${pct(all, 99).toFixed(0)} ms; ${errors} errors, ${limited} rate-limited.`)
process.exit(errors > 0 ? 1 : 0)
