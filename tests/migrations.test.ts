import { TEST_DATABASE_URL } from './env'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { after, test } from 'node:test'
import { is } from 'drizzle-orm'
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core'
import postgres from 'postgres'
import * as core from '@/db/schema'
import * as mobile from '@/db/schema-mobile'

const root = path.join(__dirname, '..')
const url = new URL(TEST_DATABASE_URL)
const name = `${url.pathname.slice(1)}_adopt`
url.pathname = `/${name}`
const admin = postgres(TEST_DATABASE_URL, { max: 1, onnotice: () => {} })

const run = (...args: string[]) =>
  spawnSync(process.execPath, ['--import', 'tsx', path.join(root, 'scripts/migrate.ts'), ...args], {
    env: { ...process.env, DATABASE_URL: url.href },
    encoding: 'utf8',
  })

after(async () => {
  await admin.unsafe(`drop database if exists "${name}"`)
  await admin.end()
})

test('migrations create every table and column the code uses', async () => {
  const rows = await admin`select table_name as t, column_name as c from information_schema.columns where table_schema = 'public'`
  const live = new Set(rows.map((r) => `${r.t}.${r.c}`))
  const tables = [...Object.values(core), ...Object.values(mobile)].filter((v) => is(v, PgTable)) as PgTable[]
  assert.ok(tables.length >= 44)
  const missing = tables.flatMap((table) => {
    const config = getTableConfig(table)
    return config.columns.map((c) => `${config.name}.${c.name}`).filter((k) => !live.has(k))
  })
  assert.deepEqual(missing, [])
})

test('an existing database is adopted without losing data, and only on request', async () => {
  await admin.unsafe(`drop database if exists "${name}"`)
  await admin.unsafe(`create database "${name}"`)
  const sql = postgres(url.href, { max: 1, onnotice: () => {} })
  try {
    // What production looks like today: tables from `push`, no history, whole-number weights.
    const baseline = readFileSync(path.join(root, 'migrations/0000_baseline.sql'), 'utf8')
    for (const part of baseline.split('--> statement-breakpoint')) await sql.unsafe(part)
    // A real database built by `push` never got weekly_checkins: adoption creates a table that
    // is entirely absent, but still refuses a table that exists with missing columns (below).
    await sql`drop table weekly_checkins`
    const [user] = await sql`insert into users (email, name, current_weight) values ('old@example.test', 'Old', 72) returning id`
    const [exercise] = await sql`insert into exercises (name, slug, category, difficulty, location, equipment, description, step_by_step) values ('Squat', 'squat', 'strength', 'beginner', 'both', '{none}', 'Test', '[]') returning id`
    // The app wrote times as UTC wall-clock values into columns without a timezone.
    const [session] = await sql`insert into workout_sessions (user_id, day_name, duration, completed_at) values (${user.id}, 'Day 1', 30, '2026-03-01 23:30:00') returning id`
    await sql`insert into wearable_connections (user_id, provider, access_token, is_active) values (${user.id}, 'fitbit', 'x', 'false')`
    await sql`insert into workout_sets (user_id, session_id, exercise_id, set_number, weight) values (${user.id}, ${session.id}, ${exercise.id}, 1, 60)`

    const refused = run()
    assert.notEqual(refused.status, 0)
    assert.match(refused.stderr, /--adopt/)

    await sql`alter table users rename column name to name_x`
    const mismatch = run('--adopt')
    assert.notEqual(mismatch.status, 0)
    assert.match(mismatch.stderr, /users\.name/)
    await sql`alter table users rename column name_x to name`

    const adopted = run('--adopt')
    assert.equal(adopted.status, 0, adopted.stderr)
    assert.equal((await sql`select weight from workout_sets`)[0].weight, 60)
    await sql`update workout_sets set weight = 62.5`
    assert.equal((await sql`select weight from workout_sets`)[0].weight, 62.5)
    // Times keep their exact moment whatever the database's own timezone (this one may not be UTC).
    const [time] = await sql`select completed_at = '2026-03-01T23:30:00Z'::timestamptz as same from workout_sessions where id = ${session.id}`
    assert.equal(time.same, true)
    assert.equal((await sql`select is_active from wearable_connections`)[0].is_active, false)
    assert.match(adopted.stdout, /Created missing baseline tables: weekly_checkins/)
    const [checkinIndex] = await sql`select count(*)::int as n from pg_indexes where indexname = 'weekly_checkins_user_week_unique'`
    assert.equal(checkinIndex.n, 1)
    // 0008: a weight saved only as current_weight reaches the column the app reads.
    assert.equal((await sql`select weight from users where id = ${user.id}`)[0].weight, 72)
    assert.equal(run().status, 0)
  } finally {
    await sql.end()
  }
})

test('servers starting together migrate once, and a failed start leaves no lock behind', async () => {
  const raceName = `${name}_race`
  const raceUrl = new URL(url.href)
  raceUrl.pathname = `/${raceName}`
  await admin.unsafe(`drop database if exists "${raceName}"`)
  await admin.unsafe(`create database "${raceName}"`)
  const start = () =>
    new Promise<{ status: number | null; out: string }>((resolve) => {
      const child = spawn(process.execPath, ['--import', 'tsx', path.join(root, 'scripts/migrate.ts')], {
        env: { ...process.env, DATABASE_URL: raceUrl.href },
      })
      let out = ''
      child.stdout.on('data', (d) => (out += d))
      child.stderr.on('data', (d) => (out += d))
      child.on('close', (status) => resolve({ status, out }))
    })
  const sql = postgres(raceUrl.href, { max: 1, onnotice: () => {} })
  try {
    const runs = await Promise.all([start(), start(), start()])
    for (const r of runs) assert.equal(r.status, 0, r.out)
    // Exactly one run applied the migrations; the others waited, then found nothing to do.
    assert.equal(runs.filter((r) => /Applied \d+ migration/.test(r.out)).length, 1)
    const journal = JSON.parse(readFileSync(path.join(root, 'migrations/meta/_journal.json'), 'utf8'))
    const [history] = await sql`select count(*)::int as n from drizzle.__drizzle_migrations`
    assert.equal(history.n, journal.entries.length)

    // A refused start (tables but no history) rolls back and releases its lock with its transaction.
    await sql`drop schema drizzle cascade`
    const refused = await start()
    assert.notEqual(refused.status, 0)
    assert.match(refused.out, /--adopt/)
    const [held] = await sql`select count(*)::int as n from pg_locks where locktype = 'advisory' and objid = 721904221`
    assert.equal(held.n, 0)
    assert.equal(
      (await sql`select to_regclass('drizzle.__drizzle_migrations') is null as gone`)[0].gone,
      true,
      'a refused start must not leave a half-made history table'
    )
  } finally {
    await sql.end()
    await admin.unsafe(`drop database if exists "${raceName}"`)
  }
})

test('duplicate rows are merged cautiously before unique rules are added', async () => {
  const dupName = `${name}_dup`
  const dupUrl = new URL(url.href)
  dupUrl.pathname = `/${dupName}`
  await admin.unsafe(`drop database if exists "${dupName}"`)
  await admin.unsafe(`create database "${dupName}"`)
  const sql = postgres(dupUrl.href, { max: 1, onnotice: () => {} })
  const apply = async (file: string) => {
    for (const part of readFileSync(path.join(root, 'migrations', file), 'utf8').split('--> statement-breakpoint')) await sql.unsafe(part)
  }
  try {
    for (const file of ['0000_baseline.sql', '0001_stage1_payments_and_decimals.sql', '0002_decimal_body_weight.sql', '0003_account_deletion.sql', '0004_timezones.sql']) {
      await apply(file)
    }
    const [user] = await sql`insert into users (email) values ('dup@example.test') returning id`
    // Older row saved as JSON text (how the app wrote it), newer row as a plain array.
    await sql`insert into user_medical_history (user_id, medical_conditions, affected_joints, exclude_heavy_lifting, updated_at) values
      (${user.id}, to_jsonb('["knee_pain"]'::text), '["knee"]', true, now() - interval '1 day'),
      (${user.id}, '["lower_back_pain"]', to_jsonb('[]'::text), false, now())`
    await sql`insert into ai_usage_quotas (user_id, feature, used_count, monthly_limit, reset_at) values
      (${user.id}, 'chat', 7, 25, now()), (${user.id}, 'chat', 0, 25, now())`

    await apply('0005_unique_rules.sql')

    const history = await sql`select medical_conditions, affected_joints, exclude_heavy_lifting from user_medical_history`
    assert.equal(history.length, 1)
    assert.deepEqual([...history[0].medical_conditions].sort(), ['knee_pain', 'lower_back_pain'])
    assert.deepEqual(history[0].affected_joints, ['knee'])
    assert.equal(history[0].exclude_heavy_lifting, true)
    assert.deepEqual((await sql`select used_count from ai_usage_quotas`).map((r) => r.used_count), [7])
    await assert.rejects(sql`insert into ai_usage_quotas (user_id, feature, used_count, monthly_limit, reset_at) values (${user.id}, 'chat', 0, 25, now())`)

    // Personal details already in the AI cache are removed, in both stored forms.
    await sql`insert into ai_response_cache (cache_key, feature, response, metadata) values
      ('a', 'chat', '{}', ${sql.json({ userMessage: 'my knee hurts', experienceLevel: 'beginner' })}),
      ('b', 'planner', '{}', to_jsonb('{"medicalConditions":["knee_pain"],"goal":"strength"}'::text))`
    await apply('0006_ai_cache_privacy.sql')
    const cached = await sql`select cache_key, metadata from ai_response_cache order by cache_key`
    assert.deepEqual(cached.map((r) => r.metadata), [{ experienceLevel: 'beginner' }, { goal: 'strength' }])

    // WRK-02: sessions that were only opened stop counting; finished ones keep their time.
    const [exercise] = await sql`insert into exercises (name, slug, category, difficulty, location, equipment, description, step_by_step) values ('Row', 'row', 'strength', 'beginner', 'both', '{none}', 'Test', '[]') returning id`
    const [opened] = await sql`insert into workout_sessions (user_id, day_name, duration, completed_at, created_at) values (${user.id}, 'Opened', 0, '2026-03-01T10:00:00Z', '2026-03-01T10:00:00Z') returning id`
    const [finished] = await sql`insert into workout_sessions (user_id, day_name, duration, completed_at, created_at) values (${user.id}, 'Finished', 40, '2026-03-02T11:00:00Z', '2026-03-02T10:20:00Z') returning id`
    const [logged] = await sql`insert into workout_sessions (user_id, day_name, duration, completed_at, created_at) values (${user.id}, 'Logged only', 0, '2026-03-03T09:00:00Z', '2026-03-03T09:00:00Z') returning id`
    await sql`insert into workout_sets (user_id, session_id, exercise_id, set_number, weight) values (${user.id}, ${logged.id}, ${exercise.id}, 1, 50)`
    await apply('0007_session_status.sql')
    const sessions = await sql`select id, status, completed_at, started_at from workout_sessions`
    const byId = new Map(sessions.map((r) => [r.id, r]))
    const row = (id: string) => byId.get(id)!
    assert.equal(row(opened.id).status, 'abandoned')
    assert.equal(row(opened.id).completed_at, null)
    assert.equal(row(opened.id).started_at.toISOString(), '2026-03-01T10:00:00.000Z')
    assert.equal(row(finished.id).status, 'completed')
    assert.equal(row(finished.id).completed_at.toISOString(), '2026-03-02T11:00:00.000Z')
    assert.equal(row(finished.id).started_at.toISOString(), '2026-03-02T10:20:00.000Z')
    assert.equal(row(logged.id).status, 'completed')
    await assert.rejects(sql`update workout_sessions set status = 'done' where id = ${finished.id}`)
  } finally {
    await sql.end()
    await admin.unsafe(`drop database if exists "${dupName}"`)
  }
})
