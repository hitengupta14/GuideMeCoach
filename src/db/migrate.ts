/** Applies the versioned migrations in the repository's migrations directory. */
import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'

const folder = path.resolve(process.cwd(), 'migrations')

type Snapshot = { tables: Record<string, { name: string; columns: Record<string, { name: string }> }> }

export async function migrateDatabase({ adopt = false }: { adopt?: boolean } = {}) {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is required.')

  const sql = postgres(url, { max: 1, onnotice: () => {} })
  let locked = false
  try {
    // Serialize startup across multiple server instances sharing this database.
    await sql`select pg_advisory_lock(721904221)`
    locked = true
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
    try {
      if (locked) await sql`select pg_advisory_unlock(721904221)`
    } finally {
      await sql.end()
    }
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

  await sql.begin(async (transaction) => {
    // postgres.js typings drop the tagged-template signature from TransactionSql; it is still callable.
    const tx = transaction as unknown as postgres.Sql
    for (const statement of creates) await tx.unsafe(statement)
    await tx`create schema if not exists drizzle`
    await tx`create table if not exists drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)`
    await tx`insert into drizzle.__drizzle_migrations (hash, created_at) values (${hash}, ${baseline.when})`
  })
  if (absentTables.length > 0) console.log(`Created missing baseline tables: ${absentTables.join(', ')}.`)
  console.log('Existing database matches the baseline; recorded it as applied.')
}
