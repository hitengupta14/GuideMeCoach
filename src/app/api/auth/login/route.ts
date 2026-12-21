import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { users } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { loginSchema } from '@/lib/validations'
import { logger } from '@/lib/logger'
import { loginIpRateLimiter, clientIpAddress } from '@/lib/rate-limit'
import { checkPasswordLogin } from '@/lib/password-login'
import { z } from 'zod'
import { SignJWT } from 'jose'
import { createRefreshToken, tokenFieldsForClient } from '@/lib/refresh-token'
import { getJwtSecretKey } from '@/lib/jwt'
import { withApiTelemetry } from '@/lib/api-telemetry'
import { computeProfileCompletion, setProfileCompleteCookie } from '@/lib/profile-completion'

export const runtime = 'nodejs'

async function login(request: NextRequest) {
  try {
    const JWT_SECRET = getJwtSecretKey()
    // Rate limiting
    const rateLimitResult = await loginIpRateLimiter(request)
    if (!rateLimitResult.allowed) {
      logger.warn('Login rate limit exceeded', { ip: clientIpAddress(request) })
      return NextResponse.json(
        { error: 'Too many login attempts. Please try again later.' },
        {
          status: 429,
          headers: { 'Retry-After': String(rateLimitResult.retryAfter) },
        }
      )
    }

    const body = await request.json()

    // Validate input with Zod
    const validated = loginSchema.parse(body)
    const { email, password } = validated

    const check = await checkPasswordLogin(request, email, password)
    if (!check.ok) {
      return NextResponse.json(
        { error: check.error, ...(check.code ? { code: check.code } : {}), ...(check.email ? { email: check.email } : {}) },
        { status: check.status, ...(check.retryAfter ? { headers: { 'Retry-After': String(check.retryAfter) } } : {}) }
      )
    }

    const [foundUser] = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        passwordHash: users.passwordHash,
        emailVerified: users.emailVerified,
        height: users.height,
        weight: users.weight,
        age: users.age,
        gender: users.gender,
        experienceLevel: users.experienceLevel,
        goals: users.goals,
        medicalConditions: users.medicalConditions,
        availableEquipment: users.availableEquipment,
        timeAvailability: users.timeAvailability,
        preferredLocation: users.preferredLocation,
        targetWeight: users.targetWeight,
        isAdmin: users.isAdmin,
        adminRole: users.adminRole,
        lastLoginAt: users.lastLoginAt,
        status: users.status,
      })
      .from(users)
      .where(eq(users.id, check.userId))
      .limit(1)

    // Update last login
    await db
      .update(users)
      .set({ lastLoginAt: new Date() })
      .where(eq(users.id, foundUser.id))

    // Generate JWT access token (short-lived: 1 hour)
    const token = await new SignJWT({ userId: foundUser.id })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(JWT_SECRET)

    // Create refresh token (long-lived: 30 days)
    const userAgent = request.headers.get('user-agent') || undefined
    const platform = request.headers.get('x-platform') || undefined
    const deviceName = request.headers.get('x-device-name') || undefined
    const appVersion = request.headers.get('x-app-version') || undefined
    const ipAddress = clientIpAddress(request)

    const refreshToken = await createRefreshToken(
      foundUser.id,
      {
        userAgent,
        platform,
        deviceName,
        appVersion,
      },
      ipAddress
    )

    // Create response
    const response = NextResponse.json(
      {
        success: true,
        message: 'Login successful',
        data: {
          ...tokenFieldsForClient(request, { token, refreshToken }),
          user: {
            id: foundUser.id,
            email: foundUser.email,
            name: foundUser.name,
            height: foundUser.height,
            weight: foundUser.weight,
            age: foundUser.age,
            experienceLevel: foundUser.experienceLevel,
            goals: foundUser.goals,
            isAdmin: foundUser.isAdmin,
            adminRole: foundUser.adminRole,
          },
        },
      },
      { status: 200 }
    )

    const completion = computeProfileCompletion(foundUser)
    setProfileCompleteCookie(response, completion.isComplete)

    // Set HTTP-only cookies: short-lived access token + long-lived refresh token
    const isProduction = process.env.NODE_ENV === 'production'
    
    response.cookies.set('session', token, {
      httpOnly: true,
      secure: isProduction, // true on Vercel (HTTPS enforced)
      sameSite: 'lax', // Allows cross-site GET requests to include the cookie
      maxAge: 60 * 60, // 1 hour (matches JWT expiry)
      path: '/', // Available to all paths
    })
    response.cookies.set('refresh_token', refreshToken.token, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60, // 30 days
      path: '/',
    })

    logger.info('User login successful', { userId: foundUser.id })
    return response
  } catch (error) {
    if (error instanceof z.ZodError) {
      logger.warn('Login validation failed', { errors: error.issues })
      return NextResponse.json(
        {
          error: 'Validation failed',
          issues: error.issues.map(i => ({ path: i.path.join('.'), message: i.message })),
        },
        { status: 400 }
      )
    }

    logger.error('Login error', error as Error)
    return NextResponse.json(
      { error: 'Login failed' },
      { status: 500 }
    )
  }
}

const handler = withApiTelemetry(login, { name: 'auth.login', includeUserId: false })

export async function POST(request: NextRequest) {
  return handler(request, { params: Promise.resolve({}) })
}
