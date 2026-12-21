import 'server-only'

import { createHash } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { users } from '@/db/schema'
import { hashPassword, passwordNeedsRehash, verifyPassword } from '@/lib/auth'
import { createRateLimiter } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'

// Compared against when the email is unknown, so an unknown email takes as long as a wrong password.
let decoyHash: Promise<string> | null = null
const getDecoyHash = () => (decoyHash ??= hashPassword('decoy-password-that-never-matches'))

// Guessing one account's password is limited by account, not only by network address,
// because many mobile users share one address.
const accountLimiter = createRateLimiter(15 * 60 * 1000, 10, (request) => request.headers.get('x-login-account') ?? '')

export type PasswordLoginResult =
  | { ok: true; userId: string }
  | { ok: false; status: number; error: string; code?: string; email?: string; retryAfter?: number }

/**
 * Checks an email and password. Account state (blocked, unverified) is only revealed after the
 * password is proven, so nobody can learn whether an email is registered or its state.
 */
export async function checkPasswordLogin(request: Request, email: string, password: string): Promise<PasswordLoginResult> {
  const normalizedEmail = email.trim().toLowerCase()

  // The limiter key is stored, so it holds a hash of the email, not the email.
  const accountKey = createHash('sha256').update(normalizedEmail).digest('hex')
  const keyed = new Request(request.url, { headers: { 'x-login-account': `login-account:${accountKey}` } })
  const limit = await accountLimiter(keyed)
  if (!limit.allowed) {
    return {
      ok: false,
      status: 429,
      error: 'Too many login attempts. Please try again later.',
      retryAfter: limit.retryAfter,
    }
  }

  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      passwordHash: users.passwordHash,
      emailVerified: users.emailVerified,
      status: users.status,
    })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1)

  const valid = await verifyPassword(password, user?.passwordHash ?? (await getDecoyHash()))
  if (!user || !user.passwordHash || !valid) {
    return { ok: false, status: 401, error: 'Invalid credentials' }
  }

  if (user.status && user.status !== 'active') {
    return {
      ok: false,
      status: 403,
      error: user.status === 'blocked' ? 'Your account is blocked. Please contact support.' : 'Your account is not active.',
      code: user.status === 'blocked' ? 'ACCOUNT_BLOCKED' : user.status === 'deleted' ? 'ACCOUNT_DELETED' : 'ACCOUNT_INACTIVE',
    }
  }

  if (!user.emailVerified) {
    return {
      ok: false,
      status: 403,
      error: 'Please verify your email before logging in',
      code: 'EMAIL_NOT_VERIFIED',
      email: user.email,
    }
  }

  if (passwordNeedsRehash(user.passwordHash)) {
    try {
      await db.update(users).set({ passwordHash: await hashPassword(password) }).where(eq(users.id, user.id))
    } catch (error) {
      // The old hash still works, so a failed upgrade must not block the login.
      logger.warn('Password hash upgrade failed', { userId: user.id, error: String(error) })
    }
  }

  return { ok: true, userId: user.id }
}
