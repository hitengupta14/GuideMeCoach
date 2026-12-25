#!/usr/bin/env node
/**
 * Restore and rollback drill (Stage 9). Run before a release that adds migrations:
 *
 *   node scripts/drill-restore-rollback.mjs <backup folder> <local server URL>
 *   e.g. node scripts/drill-restore-rollback.mjs ~/GuideMeCoach-backups/<time> postgresql://me@127.0.0.1:5432/postgres
 *
 * Against a Postgres on THIS machine only, it:
 *   1. restores the backup into a new empty database and checks every table's row count against
 *      the backup's manifest;
 *   2. applies every newer migration, as a deploy would, and checks no rows changed;
 *   3. undoes those migrations newest first, using the "Undo" lines in each file's header;
 *   4. checks the result has exactly the structure and rows of a second, fresh restore;
 *   5. drops both databases, which hold a copy of personal data.
 *
 * It never reads DATABASE_URL and refuses any host that is not 127.0.0.1, localhost or ::1.
 */
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import postgres from 'postgres'

const [backup, serverUrl] = process.argv.slice(2)
if (!backup || !serverUrl) {
  console.error('Usage: node scripts/drill-restore-rollback.mjs <backup folder> <local server URL>')
  process.exit(2)
}
const server = new URL(serverUrl)
if (!['127.0.0.1', 'localhost', '[::1]', '::1'].includes(server.hostname)) {
  console.error('Refusing: the drill runs only against a Postgres on this machine.')
  process.exit(2)
}
const manifest = JSON.parse(fs.readFileSync(path.join(backup, 'manifest.json'), 'utf8'))
const stamp = Date.now()
const names = { drill: `gmc_drill_${stamp}`, fresh: `gmc_drill_fresh_${stamp}` }
const urlOf = (db) => Object.assign(new URL(serverUrl), { pathname: '/' + db }).toString()
const admin = postgres(serverUrl, { max: 1, onnotice: () => {} })
const run = (cmd, args, env = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } }).toString()

async function counts(url) {
  const sql = postgres(url, { max: 1 })
  const out = {}
  for (const { schema, table } of Object.values(manifest.tables)) {
    out[`${schema}.${table}`] = (await sql`select count(*)::int as n from ${sql(schema)}.${sql(table)}`)[0].n
  }
  await sql.end()
  return out
}
async function shape(url) {
  const sql = postgres(url, { max: 1 })
  const parts = [
    await sql`select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' order by 1, 2`,
    await sql`select tablename, indexname, indexdef from pg_indexes where schemaname = 'public' order by 1, 2`,
    await sql`select conrelid::regclass::text as t, conname, pg_get_constraintdef(oid) as d from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2`,
  ]
  await sql.end()
  return crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex')
}
function undoOf(file) {
  const header = []
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.startsWith('--')) break
    header.push(line.replace(/^--\s?/, '').trim())
  }
  const at = header.findIndex((l) => /^(To u|U)ndo:/.test(l))
  if (at < 0) throw new Error(`${file} has no Undo lines in its header`)
  return [header[at].replace(/^(To u|U)ndo:\s*/, ''), ...header.slice(at + 1)].filter(Boolean).join('\n')
}
const expectRows = (label, got) => {
  const wrong = Object.values(manifest.tables).filter(({ schema, table, rows }) => {
    const key = `${schema}.${table}`
    return key !== 'drizzle.__drizzle_migrations' && got[key] !== rows
  })
  if (wrong.length) throw new Error(`${label}: row counts differ in ${wrong.map((t) => t.table).join(', ')}`)
  console.log(`  ${label}: every table matches the backup`)
}

let failed = false
try {
  for (const db of Object.values(names)) await admin.unsafe(`create database ${db}`)
  const drill = urlOf(names.drill)
  const fresh = urlOf(names.fresh)

  console.log('1. Restore')
  let t = Date.now()
  run('node', ['scripts/restore-database.mjs', backup, drill])
  console.log(`  restored in ${((Date.now() - t) / 1000).toFixed(1)} s`)
  const before = await counts(drill)
  expectRows('restored copy', before)
  const applied = before['drizzle.__drizzle_migrations']

  console.log('2. Migrate, as a deploy would')
  const out = run('node', ['--import', 'tsx', 'scripts/migrate.ts'], { DATABASE_URL: drill })
  console.log('  ' + (out.trim().split('\n').pop() || ''))
  expectRows('after migrating', await counts(drill))
  const after = (await counts(drill))['drizzle.__drizzle_migrations']

  console.log('3. Undo, newest first')
  const files = fs.readdirSync('migrations').filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort()
  const newer = files.slice(applied, after).reverse()
  const sql = postgres(drill, { max: 1, onnotice: () => {} })
  for (const file of newer) {
    const undo = undoOf(path.join('migrations', file))
    await sql.begin(async (tx) => {
      await tx.unsafe(undo)
      if (!/__drizzle_migrations/.test(undo)) {
        await tx`delete from drizzle.__drizzle_migrations where id = (select max(id) from drizzle.__drizzle_migrations)`
      }
    })
    console.log(`  undone ${file}`)
  }
  await sql.end()

  console.log('4. Compare with a fresh restore')
  run('node', ['scripts/restore-database.mjs', backup, fresh])
  expectRows('after undo', await counts(drill))
  const [a, b] = [await shape(drill), await shape(fresh)]
  if (a !== b) throw new Error('after undo, the structure differs from a fresh restore')
  console.log('  structure matches a fresh restore')
  console.log(`\nDrill passed: ${newer.length} migration(s) applied and undone on a copy of the backup.`)
} catch (error) {
  failed = true
  console.error(`\nDrill failed: ${error.message}`)
} finally {
  for (const db of Object.values(names)) await admin.unsafe(`drop database if exists ${db} with (force)`)
  console.log('5. Drill databases dropped')
  await admin.end()
}
process.exit(failed ? 1 : 0)
