/** Applies the versioned migrations in the repository's migrations directory. */
import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import postgres from 'postgres'
import { readMigrationFiles } from 'drizzle-orm/migrator'

const folder = path.resolve(process.cwd(), 'migrations')
const LOCK_ID = 721904221

type Snapshot = { tables: Record<string, { name: string; columns: Record<string, { name: string }> }> }

/**
 * Everything runs in one transaction that holds a transaction-level advisory lock.
 *
 * A session lock (pg_advisory_lock) is not safe behind a transaction pooler such as Supabase's
 * on port 6543: each statement may go to a different server connection, so the unlock can miss
 * the connection that holds the lock, and the next start waits on it until the statement
 * timeout. A transaction stays on one connection, and its lock is released when it ends, even
 * if this process dies. If a migration fails, the whole run rolls back and nothing is recorded.
 *
 * It applies and records migrations exactly as drizzle's migrator does (same files, hashes and
 * history table), so either can be used on the same database.
 */
export async function migrateDatabase({ adopt = false }: { adopt?: boolean } = {}) {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is required.')

  // prepare: false because transaction poolers do not keep prepared statements between transactions.
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} })
  try {
    const applied = await sql.begin(async (transaction) => {
      // postgres.js typings drop the tagged-template signature from TransactionSql; it is still callable.
      const tx = transaction as unknown as postgres.Sql
      // Give up with an error, instead of hanging, if another instance holds the lock or a table is busy.
      await tx`set local lock_timeout = '60s'`
      // Serialize startup across multiple server instances sharing this database.
      await tx`select pg_advisory_xact_lock(${LOCK_ID})`

      const [{ hasUsers, hasHistory }] = await tx<{ hasUsers: boolean; hasHistory: boolean }[]>`
        select to_regclass('public.users') is not null as "hasUsers",
               to_regclass('drizzle.__drizzle_migrations') is not null as "hasHistory"`
      const recorded = hasHistory
        ? Number((await tx`select count(*) as n from drizzle.__drizzle_migrations`)[0].n)
        : 0

      if (hasUsers && recorded === 0) {
        if (!adopt) {
          throw new Error(
            'This database already has tables but no migration history. Back it up, then run: npm run db:migrate -- --adopt'
          )
        }
        await adoptBaseline(tx)
      }

      return applyPending(tx)
    })
    console.log(
      applied.length > 0
        ? `Applied ${applied.length} migration(s): ${applied.join(', ')}. Migrations are up to date.`
        : 'Migrations are up to date.'
    )
  } finally {
    await sql.end()
  }
}

/** The same steps as drizzle's PgDialect.migrate, inside the caller's transaction. Returns the tags applied. */
async function applyPending(tx: postgres.Sql) {
  const journal = JSON.parse(fs.readFileSync(path.join(folder, 'meta/_journal.json'), 'utf8')) as {
    entries: { tag: string; when: number }[]
  }
  const migrations = readMigrationFiles({ migrationsFolder: folder })

  await tx`create schema if not exists drizzle`
  await tx`create table if not exists drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)`
  const [last] = await tx<{ created_at: string }[]>`
    select created_at from drizzle.__drizzle_migrations order by created_at desc limit 1`

  const applied: string[] = []
  for (const [index, migration] of migrations.entries()) {
    if (last && Number(last.created_at) >= migration.folderMillis) continue
    for (const statement of migration.sql) await tx.unsafe(statement)
    await tx`insert into drizzle.__drizzle_migrations (hash, created_at) values (${migration.hash}, ${migration.folderMillis})`
    applied.push(journal.entries[index].tag)
  }
  return applied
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

  // Already inside the caller's transaction: if anything later fails, none of this is kept.
  for (const statement of creates) await sql.unsafe(statement)
  await sql`create schema if not exists drizzle`
  await sql`create table if not exists drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)`
  await sql`insert into drizzle.__drizzle_migrations (hash, created_at) values (${hash}, ${baseline.when})`
  if (absentTables.length > 0) console.log(`Created missing baseline tables: ${absentTables.join(', ')}.`)
  console.log('Existing database matches the baseline; recorded it as applied.')
}
