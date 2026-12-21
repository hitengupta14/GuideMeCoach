import { NextRequest, NextResponse } from 'next/server'
import { clientIpAddress } from '@/lib/rate-limit'
import { jwtVerify, createRemoteJWKSet } from 'jose'
import { db } from '@/db'
import { users } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { SignJWT } from 'jose'
import { getJwtSecretKey } from '@/lib/jwt'
import { linkGoogleSignIn } from '@/lib/google-link'
import { createRefreshToken, tokenFieldsForClient } from '@/lib/refresh-token'
import { getPremiumStatus } from '@/lib/entitlements'
import { logger } from '@/lib/logger'
import { getGlobalAppSettings } from '@/lib/app-settings'

function getAllowedGoogleClientIds(): string[] {
  const ids = [
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_IOS_CLIENT_ID,
    process.env.GOOGLE_ANDROID_CLIENT_ID,
  ].filter(Boolean) as string[]

  const extra = (process.env.GOOGLE_ALLOWED_CLIENT_IDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  for (const id of extra) ids.push(id)
  return Array.from(new Set(ids))
}

// This endpoint handles Google Sign-In from mobile apps
// Mobile apps use expo-auth-session which gets the ID token directly from Google
export async function POST(request: NextRequest) {
  const JWT_SECRET = getJwtSecretKey()
  try {
    const appSettings = await getGlobalAppSettings()
    if (!appSettings.enableSocialAuth) {
      return NextResponse.json(
        { success: false, error: 'Social login is currently disabled' },
        { status: 403 }
      )
    }

    const body = await request.json()
    const { idToken } = body

    if (!idToken) {
      return NextResponse.json(
        { success: false, error: 'ID token is required' },
        { status: 400 }
      )
    }

    const clientIds = getAllowedGoogleClientIds()
    if (clientIds.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Google OAuth not configured' },
        { status: 500 }
      )
    }

    // Verify ID token with Google's JWKS
    const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))

    let payload: any
    try {
      ;({ payload } = await jwtVerify(idToken, JWKS, {
        issuer: ['https://accounts.google.com', 'accounts.google.com'],
        audience: clientIds,
      }))
    } catch (error) {
      logger.warn('Google ID token verification failed', {
        error: error instanceof Error ? error.message : String(error),
      })
      return NextResponse.json(
        { success: false, error: 'Invalid Google token' },
        { status: 401 }
      )
    }

    const email = (payload.email as string) || ''
    const name = (payload.name as string) || ''
    const emailVerified = Boolean(payload.email_verified)

    if (!email) {
      return NextResponse.json(
        { success: false, error: 'Email not found in Google profile' },
        { status: 400 }
      )
    }

    // Find or create user
    let user = await db.query.users.findFirst({
      where: eq(users.email, email.toLowerCase()),
    })

    if (!user) {
      // Create new user
      const [newUser] = await db
        .insert(users)
        .values({
          email: email.toLowerCase(),
          name: name || email.split('@')[0],
          passwordHash: null, // No password for OAuth users
          emailVerified: emailVerified,
          lastLoginAt: new Date(),
        })
        .returning()

      user = newUser
    } else {
      if (user.status && user.status !== 'active') {
        return NextResponse.json(
          {
            success: false,
            error:
              user.status === 'blocked'
                ? 'Your account is blocked. Please contact support.'
                : 'Your account is not active.',
            code:
              user.status === 'blocked'
                ? 'ACCOUNT_BLOCKED'
                : user.status === 'deleted'
                  ? 'ACCOUNT_DELETED'
                  : 'ACCOUNT_INACTIVE',
          },
          { status: 403 }
        )
      }

      const linked = await linkGoogleSignIn(user, { emailVerified, name })
      if (!linked.ok) {
        return NextResponse.json(
          {
            success: false,
            error: 'Google has not verified this email address, so it cannot sign in to an existing account.',
            code: 'GOOGLE_EMAIL_UNVERIFIED',
          },
          { status: 403 }
        )
      }
    }

    const token = await new SignJWT({ userId: user.id })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(JWT_SECRET)

    const userAgent = request.headers.get('user-agent') || undefined
    const platform = request.headers.get('x-platform') || undefined
    const deviceName = request.headers.get('x-device-name') || undefined
    const appVersion = request.headers.get('x-app-version') || undefined
    const ipAddress = clientIpAddress(request)

    const refreshToken = await createRefreshToken(
      user.id,
      { userAgent, platform, deviceName, appVersion },
      ipAddress
    )

    const premium = await getPremiumStatus(user.id)

    const response = NextResponse.json({
      success: true,
      data: {
        ...tokenFieldsForClient(request, { token, refreshToken }),
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          isPremium: premium.isPremium,
          isAdmin: user.isAdmin,
          adminRole: user.adminRole,
        },
      },
    })

    response.cookies.set('session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60,
      path: '/',
    })
    response.cookies.set('refresh_token', refreshToken.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60,
      path: '/',
    })

    logger.info('Google sign-in successful', { userId: user.id })
    return response
  } catch (error) {
    console.error('Google Sign-In Error:', error)
    
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Authentication failed' 
      },
      { status: 500 }
    )
  }
}
