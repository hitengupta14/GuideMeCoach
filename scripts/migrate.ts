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
  const missing = Object.values(snapshot.tables).flatMap((t) =>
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
  const hash = crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.join(folder, `${baseline.tag}.sql`), 'utf8'))
    .digest('hex')

  await sql.begin(async (tx) => {
    await tx`create schema if not exists drizzle`
    await tx`create table if not exists drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)`
    await tx`insert into drizzle.__drizzle_migrations (hash, created_at) values (${hash}, ${baseline.when})`
  })
  console.log('Existing database matches the baseline; recorded it as applied.')
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
