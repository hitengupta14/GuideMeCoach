/**
 * Maintenance mode (ADM-02), checked by the proxy on every request.
 *
 * When an admin turns it on in Admin > Settings, people see the maintenance page and the API
 * answers 503 with code MAINTENANCE, so the web and mobile apps stop writing data. Admins keep
 * full access, and so do sign-in, payment webhooks, scheduled jobs, health checks and
 * unsubscribe links, so nothing that arrives from outside is lost.
 *
 * The setting is read with its own single database connection (the proxy should not open the
 * app's pool) and kept for 30 seconds, so a change takes effect within half a minute. If the
 * database cannot be read, the last value read is kept; before any read it counts as off.
 */

import postgres from 'postgres'

const TTL_MS = 30_000

/** Paths that keep working during maintenance. */
const ALWAYS_OPEN = [
  '/maintenance',
  '/admin',
  '/api/admin',
  '/auth',
  '/api/auth',
  '/api/v1/auth',
  '/api/webhooks',
  '/api/cron',
  '/api/health',
  '/api/email/unsubscribe',
  '/unsubscribe',
  '/privacy',
  '/terms',
]

export function isOpenDuringMaintenance(pathname: string): boolean {
  return ALWAYS_OPEN.some((path) => pathname === path || pathname.startsWith(`${path}/`))
}

let sql: ReturnType<typeof postgres> | null = null
function connection() {
  if (!sql && process.env.DATABASE_URL) {
    sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1, idle_timeout: 20, connect_timeout: 5 })
  }
  return sql
}

let setting: { on: boolean; at: number } | null = null
const admins = new Map<string, { admin: boolean; at: number }>()

export async function maintenanceOn(now: number = Date.now()): Promise<boolean> {
  if (setting && now - setting.at < TTL_MS) return setting.on
  try {
    const db = connection()
    if (!db) return false
    // Drizzle (0.29 with postgres.js) stores jsonb as a JSON string, so unwrap that form too.
    const rows = await db`select (case jsonb_typeof(value) when 'string' then (value #>> '{}')::jsonb else value end
      ->> 'maintenanceMode')::boolean as on from app_settings where key = 'global' limit 1`
    setting = { on: rows[0]?.on === true, at: now }
  } catch {
    // Keep the last value read; try again on the next request after a short pause.
    setting = { on: setting?.on ?? false, at: now - TTL_MS + 5_000 }
  }
  return setting.on
}

/** Whether this signed-in person is an active admin. Only asked while maintenance is on. */
export async function isAdminUser(userId: string, now: number = Date.now()): Promise<boolean> {
  const known = admins.get(userId)
  if (known && now - known.at < TTL_MS) return known.admin
  try {
    const db = connection()
    if (!db) return false
    const rows = await db`select is_admin from users where id = ${userId} and status = 'active' limit 1`
    const admin = rows[0]?.is_admin === true
    if (admins.size > 1000) admins.clear()
    admins.set(userId, { admin, at: now })
    return admin
  } catch {
    return known?.admin ?? false
  }
}

/** For tests: forget cached values. */
export function forgetMaintenanceCache() {
  setting = null
  admins.clear()
}
