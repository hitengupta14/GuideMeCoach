import { TEST_DATABASE_URL } from './env'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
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
    const [user] = await sql`insert into users (email, name) values ('old@example.test', 'Old') returning id`
    const [exercise] = await sql`insert into exercises (name, slug, category, difficulty, location, equipment, description, step_by_step) values ('Squat', 'squat', 'strength', 'beginner', 'both', '{none}', 'Test', '[]') returning id`
    const [session] = await sql`insert into workout_sessions (user_id, day_name, duration, completed_at) values (${user.id}, 'Day 1', 30, now()) returning id`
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
    assert.equal(run().status, 0)
  } finally {
    await sql.end()
  }
})
