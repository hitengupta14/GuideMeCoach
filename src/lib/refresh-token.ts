/**
 * Refresh Token Management
 * 
 * Handles creation, validation, and rotation of refresh tokens
 * Prevents random logouts by allowing seamless JWT refresh
 */

import { db } from '@/db'
import { refreshTokens, users } from '@/db/schema'
import { eq, and, gt, inArray, lt, isNull } from 'drizzle-orm'
import { SignJWT } from 'jose'
import crypto from 'crypto'
import { getJwtSecretKey } from '@/lib/jwt'

// Token lifetimes
const ACCESS_TOKEN_EXPIRY = '1h' // Short-lived access token
const REFRESH_TOKEN_EXPIRY_DAYS = 30 // Long-lived refresh token

// A token rotated less than this long ago may still be used. Two tabs, or a phone that
// lost the response, often refresh with the same token at nearly the same moment.
const ROTATION_GRACE_MS = 30 * 1000

type DeviceInfo = {
  userAgent?: string
  platform?: string
  deviceName?: string
  appVersion?: string
}

/**
 * Generate a secure random refresh token
 */
function generateRefreshToken(): string {
  return crypto.randomBytes(64).toString('hex')
}

/**
 * Only a SHA-256 hash of each token is stored, so a database leak cannot be used to sign in.
 * Rows written before this change hold the token itself; they are still accepted until they
 * expire (at most 30 days), so nobody is signed out by the change.
 */
export function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

/** Matches a stored row for this token, whether it was saved hashed or (older rows) as is. */
export function refreshTokenMatches(token: string) {
  return inArray(refreshTokens.token, [hashRefreshToken(token), token])
}

/**
 * Generate a new JWT access token
 */
export async function generateAccessToken(userId: string): Promise<string> {
  const JWT_SECRET = getJwtSecretKey()
  return await new SignJWT({ userId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(ACCESS_TOKEN_EXPIRY)
    .sign(JWT_SECRET)
}

type Executor = Pick<typeof db, 'insert'>

/**
 * Create a new refresh token for a user
 */
export async function createRefreshToken(
  userId: string,
  deviceInfo?: DeviceInfo,
  ipAddress?: string,
  executor: Executor = db
): Promise<{ token: string; expiresAt: Date; id: string }> {
  const token = generateRefreshToken()
  const expiresAt = new Date()
  expiresAt.setDate(expiresAt.getDate() + REFRESH_TOKEN_EXPIRY_DAYS)

  const [row] = await executor
    .insert(refreshTokens)
    .values({
      userId,
      token: hashRefreshToken(token),
      expiresAt,
      deviceInfo: deviceInfo || null,
      ipAddress: ipAddress || null,
    })
    .returning({ id: refreshTokens.id })

  return { token, expiresAt, id: row.id }
}

/**
 * Validate and rotate refresh token
 * Returns new access token and refresh token on success
 *
 * Each token can be exchanged once. The exchange happens inside a transaction that locks the
 * row, so simultaneous requests cannot each get their own successor. A token that was rotated
 * within the last 30 seconds is treated as a second tab and gets a fresh token. A token used
 * again after that is treated as stolen, and every session of that user is ended.
 */
export async function rotateRefreshToken(
  oldToken: string,
  deviceInfo?: DeviceInfo,
  ipAddress?: string
): Promise<{
  accessToken: string
  refreshToken: string
  expiresAt: Date
  userId: string
} | null> {
  const outcome = await db.transaction(async (tx) => {
    const [record] = await tx
      .select({
        id: refreshTokens.id,
        userId: refreshTokens.userId,
        expiresAt: refreshTokens.expiresAt,
        revokedAt: refreshTokens.revokedAt,
        replacedBy: refreshTokens.replacedBy,
      })
      .from(refreshTokens)
      .where(refreshTokenMatches(oldToken))
      .limit(1)
      .for('update')

    if (!record || new Date() > record.expiresAt) return { kind: 'invalid' as const }

    if (record.revokedAt) {
      const recentlyRotated =
        record.replacedBy !== null && Date.now() - record.revokedAt.getTime() < ROTATION_GRACE_MS
      if (!recentlyRotated) {
        // Revoked by logout or a password change, or rotated long ago. Reuse of a rotated
        // token means someone else holds it.
        return { kind: record.replacedBy ? ('reused' as const) : ('invalid' as const), userId: record.userId }
      }
    }

    const [user] = await tx
      .select({ id: users.id, status: users.status })
      .from(users)
      .where(eq(users.id, record.userId))
      .limit(1)
    if (!user) return { kind: 'invalid' as const }
    if (user.status && user.status !== 'active') return { kind: 'inactive' as const, userId: record.userId }

    const next = await createRefreshToken(record.userId, deviceInfo, ipAddress, tx)
    if (!record.revokedAt) {
      await tx
        .update(refreshTokens)
        .set({ revokedAt: new Date(), replacedBy: next.id })
        .where(eq(refreshTokens.id, record.id))
    }
    return { kind: 'rotated' as const, userId: record.userId, next }
  })

  if (outcome.kind === 'reused' || outcome.kind === 'inactive') {
    await revokeAllUserTokens(outcome.userId)
    return null
  }
  if (outcome.kind !== 'rotated') return null

  return {
    accessToken: await generateAccessToken(outcome.userId),
    refreshToken: outcome.next.token,
    expiresAt: outcome.next.expiresAt,
    userId: outcome.userId,
  }
}

/**
 * Verify refresh token is valid (not expired, not revoked)
 */
export async function verifyRefreshToken(
  token: string
): Promise<{ userId: string; tokenId: string } | null> {
  const tokenRecord = await db
    .select({
      id: refreshTokens.id,
      userId: refreshTokens.userId,
    })
    .from(refreshTokens)
    .where(
      and(
        refreshTokenMatches(token),
        isNull(refreshTokens.revokedAt),
        gt(refreshTokens.expiresAt, new Date())
      )
    )
    .limit(1)
    .then((res) => res[0])

  if (!tokenRecord) {
    return null
  }

  return {
    userId: tokenRecord.userId,
    tokenId: tokenRecord.id,
  }
}

/**
 * Revoke a specific refresh token
 */
export async function revokeRefreshToken(token: string): Promise<boolean> {
  await db
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(and(refreshTokenMatches(token), isNull(refreshTokens.revokedAt)))

  return true
}

/**
 * Revoke all refresh tokens for a user
 * Useful for logout from all devices, password changes or security incidents
 */
export async function revokeAllUserTokens(userId: string, executor: Pick<typeof db, 'update'> = db): Promise<void> {
  await executor
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt))
    )
}

/**
 * Who may receive a refresh token in a JSON response.
 * Browsers keep it in an HTTP-only cookie, out of reach of page scripts. The mobile app needs it
 * in the response body. New app versions say so with `X-Client: mobile`; older versions send no
 * `Origin` header, which every browser sends on POST requests.
 */
export function clientReceivesTokensInBody(request: Request): boolean {
  if (request.headers.get('x-client')?.toLowerCase() === 'mobile') return true
  return !request.headers.get('origin')
}

/**
 * Clean up expired refresh tokens
 * Should be run periodically (e.g., daily cron job)
 */
export async function cleanupExpiredTokens(): Promise<number> {
  // Delete tokens expired more than 7 days ago
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - 7)

  const result = await db
    .delete(refreshTokens)
    .where(lt(refreshTokens.expiresAt, cutoffDate))

  return 0 // Drizzle doesn't return affected rows count easily
}

/**
 * Get all active refresh tokens for a user
 * Useful for "active sessions" feature
 */
export async function getUserActiveTokens(userId: string) {
  return await db
    .select({
      id: refreshTokens.id,
      createdAt: refreshTokens.createdAt,
      expiresAt: refreshTokens.expiresAt,
      deviceInfo: refreshTokens.deviceInfo,
      ipAddress: refreshTokens.ipAddress,
    })
    .from(refreshTokens)
    .where(
      and(
        eq(refreshTokens.userId, userId),
        isNull(refreshTokens.revokedAt),
        gt(refreshTokens.expiresAt, new Date())
      )
    )
    .orderBy(refreshTokens.createdAt)
}

/** Token fields for a sign-in response: present for the mobile app, left out for browsers. */
export function tokenFieldsForClient(
  request: Request,
  tokens: { token: string; refreshToken: { token: string; expiresAt: Date } }
) {
  if (!clientReceivesTokensInBody(request)) return {}
  return {
    token: tokens.token,
    refreshToken: tokens.refreshToken.token,
    refreshTokenExpiresAt: tokens.refreshToken.expiresAt.toISOString(),
  }
}
