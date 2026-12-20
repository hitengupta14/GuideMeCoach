import type { Config } from 'drizzle-kit'

const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  throw new Error('DATABASE_URL is required for drizzle-kit. Set it in your environment before running migrations.')
}

// @ts-ignore - drizzle-kit types issue
export default {
  // Include both core and mobile/payment schemas so migrations cover everything.
  schema: ['./src/db/schema.ts', './src/db/schema-mobile.ts'],
  // `drizzle/` holds the old, incomplete history and is kept for reference only.
  out: './migrations',
  driver: 'pg',
  dbCredentials: {
    connectionString: connectionString,
  },
} satisfies Config
