import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { users } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { verifyPassword, hashPassword } from '@/lib/auth'
import { logger } from '@/lib/logger'
import { verifySession } from '@/lib/auth-helpers'
import { authRateLimiter } from '@/lib/rate-limit'
import { changePasswordSchema } from '@/lib/validations'
import {
  clientReceivesTokensInBody,
  createRefreshToken,
  generateAccessToken,
  revokeAllUserTokens,
} from '@/lib/refresh-token'

/**
 * Changes the password, signs out every other device, and keeps this device signed in
 * with new tokens.
 */
export async function POST(request: NextRequest) {
  try {
    const userId = await verifySession(request)
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const limit = await authRateLimiter(request)
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many attempts. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } }
      )
    }

    const parsed = changePasswordSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid input' },
        { status: 400 }
      )
    }
    const { currentPassword, newPassword } = parsed.data

    const [foundUser] = await db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)

    if (!foundUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }
    if (!foundUser.passwordHash) {
      return NextResponse.json(
        { error: 'This account signs in with Google. Use "Forgot password" to set a password.' },
        { status: 400 }
      )
    }
    if (!(await verifyPassword(currentPassword, foundUser.passwordHash))) {
      logger.warn('Invalid current password attempt', { userId })
      return NextResponse.json({ error: 'Current password is incorrect' }, { status: 401 })
    }

    const newPasswordHash = await hashPassword(newPassword)
    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ passwordHash: newPasswordHash, passwordResetToken: null, passwordResetTokenExpiry: null, updatedAt: new Date() })
        .where(eq(users.id, foundUser.id))
      await revokeAllUserTokens(foundUser.id, tx)
    })

    // Every other device is now signed out. Give this one fresh tokens.
    const token = await generateAccessToken(foundUser.id)
    const refreshToken = await createRefreshToken(
      foundUser.id,
      {
        userAgent: request.headers.get('user-agent') || undefined,
        platform: request.headers.get('x-platform') || undefined,
        deviceName: request.headers.get('x-device-name') || undefined,
        appVersion: request.headers.get('x-app-version') || undefined,
      },
      request.ip || request.headers.get('x-forwarded-for') || undefined
    )

    logger.info('Password changed; other sessions ended', { userId })

    const response = NextResponse.json(
      {
        message: 'Password changed. You have been signed out on your other devices.',
        ...(clientReceivesTokensInBody(request)
          ? { data: { token, refreshToken: refreshToken.token, refreshTokenExpiresAt: refreshToken.expiresAt.toISOString() } }
          : {}),
      },
      { status: 200 }
    )
    const secure = process.env.NODE_ENV === 'production'
    response.cookies.set('session', token, { httpOnly: true, secure, sameSite: 'lax', maxAge: 60 * 60, path: '/' })
    response.cookies.set('refresh_token', refreshToken.token, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60,
      path: '/',
    })
    return response
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input' }, { status: 400 })
    }
    logger.error('Change password error', error as Error)
    return NextResponse.json({ error: 'An error occurred while changing password' }, { status: 500 })
  }
}
