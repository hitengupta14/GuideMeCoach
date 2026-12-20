/** Empties the test database and builds it again from the migrations. */
import { TEST_DATABASE_URL } from './env'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import postgres from 'postgres'

async function main() {
  const sql = postgres(TEST_DATABASE_URL, { max: 1, onnotice: () => {} })
  await sql.unsafe('drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public')
  await sql.end()
  execFileSync(process.execPath, ['--import', 'tsx', path.join(__dirname, '../scripts/migrate.ts')], {
    stdio: 'inherit',
    env: process.env,
  })
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
