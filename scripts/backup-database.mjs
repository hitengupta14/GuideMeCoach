// Backs up the app's database to files: the structure (schema.sql) and every table's rows (CSV),
// read in one consistent read-only snapshot. Changes nothing in the database.
//
//   npm run db:backup                 -> ~/GuideMeCoach-backups/<time>/
//   npm run db:backup -- <folder>     -> <folder>/<time>/
//
// Restore with scripts/restore-database.mjs. Works with any server version, so it does not need
// a pg_dump that matches the server. Covers the schemas the app owns (public, drizzle); Supabase's
// own schemas (auth, storage, ...) are managed by Supabase and are not included.
//
// The output holds personal data. It is written outside the repository so it cannot be committed.
import 'dotenv/config'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import postgres from 'postgres'

const SCHEMAS = ['public', 'drizzle']
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL is required.')

const base = path.resolve(process.argv[2] || path.join(os.homedir(), 'GuideMeCoach-backups'))
if (base === repo || base.startsWith(repo + path.sep)) {
  throw new Error('Backups hold personal data: choose a folder outside the repository.')
}
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const out = path.join(base, stamp)
fs.mkdirSync(path.join(out, 'data'), { recursive: true, mode: 0o700 })

const q = (name) => `"${name.replace(/"/g, '""')}"`
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} })

try {
  const manifest = await sql.begin('isolation level repeatable read read only', async (tx) => {
    const [{ version, now }] = await tx`select current_setting('server_version') as version, now() as now`

    const unsupported = await tx`
      select n.nspname || '.' || c.relname || '.' || a.attname as col
      from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = any(${SCHEMAS}) and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
        and (a.attidentity <> '' or a.attgenerated <> '')`
    const extras = await tx`
      select 'view ' || schemaname || '.' || viewname as what from pg_views where schemaname = any(${SCHEMAS})
      union all select 'function ' || n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = any(${SCHEMAS})
      union all select 'trigger ' || t.tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = any(${SCHEMAS}) and not t.tgisinternal`
    // Refuse rather than write a backup that silently leaves something out.
    if (unsupported.length || extras.length) {
      throw new Error(`This backup does not cover: ${[...unsupported.map((r) => r.col), ...extras.map((r) => r.what)].join(', ')}`)
    }

    const enums = await tx`
      select n.nspname as schema, t.typname as name, array_agg(e.enumlabel order by e.enumsortorder) as labels
      from pg_type t join pg_namespace n on n.oid = t.typnamespace join pg_enum e on e.enumtypid = t.oid
      where n.nspname = any(${SCHEMAS}) group by 1, 2 order by 1, 2`
    const sequences = await tx`
      select schemaname as schema, sequencename as name, data_type, start_value, min_value, max_value,
             increment_by, cycle, last_value
      from pg_sequences where schemaname = any(${SCHEMAS}) order by 1, 2`
    const tables = await tx`
      select n.nspname as schema, c.relname as name
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = any(${SCHEMAS}) and c.relkind = 'r' order by 1, 2`
    const columns = await tx`
      select n.nspname as schema, c.relname as table, a.attname as name,
             format_type(a.atttypid, a.atttypmod) as type, a.attnotnull as not_null,
             pg_get_expr(d.adbin, d.adrelid) as default
      from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
      left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
      where n.nspname = any(${SCHEMAS}) and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
      order by 1, 2, a.attnum`
    const constraints = await tx`
      select n.nspname as schema, c.relname as table, k.conname as name, k.contype as type,
             pg_get_constraintdef(k.oid) as def
      from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = any(${SCHEMAS}) and k.contype in ('p', 'u', 'c', 'f', 'x')
      order by case k.contype when 'f' then 1 else 0 end, 1, 2, 3`
    const indexes = await tx`
      select i.schemaname as schema, i.indexname as name, i.indexdef as def
      from pg_indexes i
      where i.schemaname = any(${SCHEMAS})
        and not exists (select 1 from pg_constraint k join pg_class ic on ic.oid = k.conindid
                        join pg_namespace n on n.oid = ic.relnamespace
                        where ic.relname = i.indexname and n.nspname = i.schemaname)
      order by 1, 2`
    const extensions = await tx`select extname as name, n.nspname as schema from pg_extension e join pg_namespace n on n.oid = e.extnamespace where extname <> 'plpgsql'`

    // The structure, in an order that restores cleanly: types and sequences, bare tables, then
    // (after the rows are loaded) keys, checks, foreign keys, indexes and sequence positions.
    const pre = ['-- GuideMeCoach database structure. Restore with scripts/restore-database.mjs.', '']
    for (const s of SCHEMAS) if (s !== 'public') pre.push(`create schema if not exists ${q(s)};`)
    // Host-specific extensions (such as Supabase's vault) may not exist on the restore server. They
    // are skipped with a notice; if a table needs one, creating that table fails loudly below.
    for (const e of extensions) {
      pre.push(`create schema if not exists ${q(e.schema)};`)
      pre.push(`do $$ begin create extension if not exists ${q(e.name)} with schema ${q(e.schema)}; exception when others then raise notice 'Skipped extension ${e.name}: %', sqlerrm; end $$;`)
    }
    for (const e of enums) {
      pre.push(`create type ${q(e.schema)}.${q(e.name)} as enum (${e.labels.map((l) => `'${l.replace(/'/g, "''")}'`).join(', ')});`)
    }
    for (const s of sequences) {
      pre.push(`create sequence ${q(s.schema)}.${q(s.name)} as ${s.data_type} increment ${s.increment_by} minvalue ${s.min_value} maxvalue ${s.max_value} start ${s.start_value}${s.cycle ? ' cycle' : ''};`)
    }
    for (const t of tables) {
      const cols = columns
        .filter((c) => c.schema === t.schema && c.table === t.name)
        .map((c) => `  ${q(c.name)} ${c.type}${c.default ? ` default ${c.default}` : ''}${c.not_null ? ' not null' : ''}`)
      pre.push(`create table ${q(t.schema)}.${q(t.name)} (\n${cols.join(',\n')}\n);`)
    }
    const post = ['']
    for (const k of constraints) post.push(`alter table ${q(k.schema)}.${q(k.table)} add constraint ${q(k.name)} ${k.def};`)
    for (const i of indexes) post.push(`${i.def};`)
    for (const s of sequences) {
      if (s.last_value !== null) post.push(`select setval('${q(s.schema)}.${q(s.name)}', ${s.last_value}, true);`)
    }
    fs.writeFileSync(path.join(out, 'schema.sql'), pre.join('\n') + '\n', { mode: 0o600 })
    fs.writeFileSync(path.join(out, 'schema-after-data.sql'), post.join('\n') + '\n', { mode: 0o600 })

    const files = {}
    for (const t of tables) {
      const file = `data/${t.schema}.${t.name}.csv`
      await pipeline(
        await tx`copy ${tx(t.schema + '.' + t.name)} to stdout with (format csv, header)`.readable(),
        fs.createWriteStream(path.join(out, file), { mode: 0o600 })
      )
      const [{ n }] = await tx.unsafe(`select count(*)::int as n from ${q(t.schema)}.${q(t.name)}`)
      files[file] = { schema: t.schema, table: t.name, rows: n }
    }
    return { serverVersion: version, snapshotAt: now, schemas: SCHEMAS, tables: files }
  })

  for (const file of ['schema.sql', 'schema-after-data.sql', ...Object.keys(manifest.tables)]) {
    const sha256 = crypto.createHash('sha256').update(fs.readFileSync(path.join(out, file))).digest('hex')
    if (manifest.tables[file]) manifest.tables[file].sha256 = sha256
    else manifest[file] = { sha256 }
  }
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 })
  const rows = Object.values(manifest.tables).reduce((sum, t) => sum + t.rows, 0)
  console.log(`Backed up ${Object.keys(manifest.tables).length} tables (${rows} rows) to ${out}`)
} catch (error) {
  fs.rmSync(out, { recursive: true, force: true })
  throw error
} finally {
  await sql.end()
}
