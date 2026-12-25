// Restores a backup made by scripts/backup-database.mjs into an EMPTY database.
//
//   node scripts/restore-database.mjs <backup folder> <target database URL>
//
// The target is never taken from .env, and the restore refuses a database that already has
// tables in the backed-up schemas, so it cannot overwrite live data by mistake. To roll
// production back, restore into a new database, check it, then point DATABASE_URL at it.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import postgres from 'postgres'

const [folder, target] = process.argv.slice(2)
if (!folder || !target) {
  console.error('Usage: node scripts/restore-database.mjs <backup folder> <target database URL>')
  process.exit(1)
}
const dir = path.resolve(folder)
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'))
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, file))).digest('hex')
for (const file of ['schema.sql', 'schema-after-data.sql']) {
  if (sha(file) !== manifest[file].sha256) throw new Error(`${file} does not match the manifest; the backup is damaged.`)
}
for (const [file, t] of Object.entries(manifest.tables)) {
  if (sha(file) !== t.sha256) throw new Error(`${file} does not match the manifest; the backup is damaged.`)
}

const sql = postgres(target, { max: 1, prepare: false, onnotice: (n) => console.log(n.message) })
try {
  const [{ n }] = await sql`
    select count(*)::int as n from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where s.nspname = any(${manifest.schemas}) and c.relkind = 'r'`
  if (n > 0) throw new Error(`The target already has ${n} tables in ${manifest.schemas.join(', ')}. Restore only into an empty database.`)

  await sql.begin(async (tx) => {
    await tx.unsafe(fs.readFileSync(path.join(dir, 'schema.sql'), 'utf8'))
    for (const [file, t] of Object.entries(manifest.tables)) {
      await pipeline(
        fs.createReadStream(path.join(dir, file)),
        await tx`copy ${tx(t.schema + '.' + t.table)} from stdin with (format csv, header)`.writable()
      )
      const [{ rows }] = await tx.unsafe(`select count(*)::int as rows from "${t.schema}"."${t.table}"`)
      if (rows !== t.rows) throw new Error(`${t.schema}.${t.table}: restored ${rows} rows, expected ${t.rows}.`)
    }
    await tx.unsafe(fs.readFileSync(path.join(dir, 'schema-after-data.sql'), 'utf8'))
  })
  const rows = Object.values(manifest.tables).reduce((sum, t) => sum + t.rows, 0)
  console.log(`Restored ${Object.keys(manifest.tables).length} tables (${rows} rows) from the snapshot taken ${manifest.snapshotAt}.`)
} finally {
  await sql.end()
}
