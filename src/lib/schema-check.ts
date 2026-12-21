import journal from '../../migrations/meta/_journal.json'
import { client } from '@/db'

/**
 * Warns at server start when the database has not had every migration in `migrations/`.
 * Code that reads a new column then fails on every request (for example Today and workout
 * logging before 0007), and the only clue is a generic 500. This makes the cause obvious.
 * Read-only, never throws, and never stops the server from starting.
 */
export async function warnIfDatabaseIsBehind() {
  try {
    const expected = journal.entries.length
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000))
    const check = (async () => {
      const [{ tracked }] = await client`
        select to_regclass('drizzle.__drizzle_migrations') is not null as tracked`
      if (!tracked) return 0
      const [{ n }] = await client`select count(*)::int as n from drizzle.__drizzle_migrations`
      return Number(n)
    })()
    const applied = await Promise.race([check, timeout])
    if (applied === null || applied >= expected) return

    const pending = journal.entries.slice(applied).map((e) => e.tag)
    console.warn(
      [
        `DATABASE IS BEHIND THE CODE: ${applied} of ${expected} migrations applied.`,
        `Pending: ${pending.join(', ')}.`,
        'Pages that use the new columns will fail with errors until this is fixed.',
        applied === 0
          ? 'Back up the database, then run: npm run db:migrate -- --adopt   (see docs/DEPLOYMENT.md)'
          : 'Back up the database, then run: npm run db:migrate   (see docs/DEPLOYMENT.md)',
      ].join('\n')
    )
  } catch {
    // A failed check must never affect the app; the requests themselves will report errors.
  }
}
