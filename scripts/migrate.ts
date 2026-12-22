/** Applies versioned migrations. Add --adopt once for an existing untracked database. */
import { migrateDatabase } from '../src/db/migrate'

migrateDatabase({ adopt: process.argv.includes('--adopt') }).catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
