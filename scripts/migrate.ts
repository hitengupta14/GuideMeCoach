/**
 * Applies the versioned migrations in `migrations/`.
 *
 *   npm run db:migrate                 new or already tracked database
 *   npm run db:migrate -- --adopt      existing database that was built with `drizzle-kit push`
 *
 * `--adopt` first checks that every table and column in the baseline already exists, then
 * records the baseline as applied without running it. It never drops or rewrites anything.
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'

const folder = path.resolve(__dirname, '../migrations')

type Snapshot = { tables: Record<string, { name: string; columns: Record<string, { name: string }> }> }

async function main() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is required.')
  const adopt = process.argv.includes('--adopt')

  const sql = postgres(url, { max: 1, onnotice: () => {} })
  try {
    const [{ hasUsers, hasHistory }] = await sql<{ hasUsers: boolean; hasHistory: boolean }[]>`
      select to_regclass('public.users') is not null as "hasUsers",
             to_regclass('drizzle.__drizzle_migrations') is not null as "hasHistory"`
    const applied = hasHistory
      ? Number((await sql`select count(*) as n from drizzle.__drizzle_migrations`)[0].n)
      : 0

    if (hasUsers && applied === 0) {
      if (!adopt) {
        throw new Error(
          'This database already has tables but no migration history. Back it up, then run: npm run db:migrate -- --adopt'
        )
      }
      await adoptBaseline(sql)
    }

    await migrate(drizzle(sql), { migrationsFolder: folder })
    console.log('Migrations are up to date.')
  } finally {
    await sql.end()
  }
}

async function adoptBaseline(sql: postgres.Sql) {
  const snapshot = JSON.parse(
    fs.readFileSync(path.join(folder, 'meta/0000_snapshot.json'), 'utf8')
  ) as Snapshot
  const rows = await sql<{ t: string; c: string }[]>`
    select table_name as t, column_name as c from information_schema.columns where table_schema = 'public'`
  const live = new Set(rows.map((r) => `${r.t}.${r.c}`))
  const liveTables = new Set(rows.map((r) => r.t))

  // A baseline table that is entirely absent was never created by `drizzle-kit push`
  // (for example weekly_checkins). It is created below from the baseline's own statements.
  // A table that exists but lacks columns is a real mismatch, and nothing is changed.
  const absentTables = Object.values(snapshot.tables)
    .map((t) => t.name)
    .filter((name) => !liveTables.has(name))
  const missing = Object.values(snapshot.tables)
    .filter((t) => liveTables.has(t.name))
    .flatMap((t) =>
      Object.values(t.columns)
        .map((c) => `${t.name}.${c.name}`)
        .filter((k) => !live.has(k))
    )
  if (missing.length > 0) {
    throw new Error(
      `This database does not match the baseline, so nothing was changed. Missing: ${missing.join(', ')}`
    )
  }

  const journal = JSON.parse(fs.readFileSync(path.join(folder, 'meta/_journal.json'), 'utf8'))
  const [baseline] = journal.entries
  const baselineSql = fs.readFileSync(path.join(folder, `${baseline.tag}.sql`), 'utf8')
  const hash = crypto.createHash('sha256').update(baselineSql).digest('hex')

  // The baseline statements that create an absent table, its indexes and its constraints.
  const statements = baselineSql.split('--> statement-breakpoint').map((s) => s.trim())
  const forTable = (name: string) =>
    statements.filter(
      (s) =>
        s.startsWith(`CREATE TABLE IF NOT EXISTS "${name}"`) ||
        new RegExp(`^CREATE (UNIQUE )?INDEX IF NOT EXISTS "[^"]+" ON "${name}"`).test(s) ||
        (s.startsWith('DO $$ BEGIN') && s.includes(`ALTER TABLE "${name}" ADD CONSTRAINT`))
    )
  const creates = absentTables.flatMap((name) => {
    const found = forTable(name)
    if (!found.some((s) => s.startsWith('CREATE TABLE'))) {
      throw new Error(`The baseline has no CREATE TABLE for ${name}, so nothing was changed.`)
    }
    return found
  })

  await sql.begin(async (tx) => {
    for (const statement of creates) await tx.unsafe(statement)
    await tx`create schema if not exists drizzle`
    await tx`create table if not exists drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)`
    await tx`insert into drizzle.__drizzle_migrations (hash, created_at) values (${hash}, ${baseline.when})`
  })
  if (absentTables.length > 0) console.log(`Created missing baseline tables: ${absentTables.join(', ')}.`)
  console.log('Existing database matches the baseline; recorded it as applied.')
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
