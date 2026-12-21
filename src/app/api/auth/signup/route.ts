import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { users } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { hashPassword } from '@/lib/auth'
import { signupSchema } from '@/lib/validations'
import { logger } from '@/lib/logger'
import { authRateLimiter } from '@/lib/rate-limit'
import { sendEmail, getAccountExistsEmailHtml, getVerificationEmailHtml } from '@/lib/email'
import { getGlobalAppSettings } from '@/lib/app-settings'
import { z } from 'zod'
import crypto from 'crypto'

// The same answer for a new and an existing email (see above).
function signupAccepted(email: string, name: string) {
  return {
    success: true,
    message: 'Account created successfully. Please verify your email to continue.',
    data: { user: { email, name, emailVerified: false } },
  }
}

export async function POST(request: NextRequest) {
  try {
    // Rate limiting
    const rateLimitResult = await authRateLimiter(request)
    if (!rateLimitResult.allowed) {
      return NextResponse.json(
        { error: 'Too many signup attempts. Please try again later.' },
        {
          status: 429,
          headers: { 'Retry-After': String(rateLimitResult.retryAfter) },
        }
	      )
	    }

    const appSettings = await getGlobalAppSettings()
    if (!appSettings.enableRegistration) {
      return NextResponse.json(
        { error: 'User registration is currently disabled' },
        { status: 403 }
      )
    }

	    const body = await request.json()

	    // Validate input with Zod
	    const validated = signupSchema.parse(body)
	    const { email, password, name } = validated

    // Check if user already exists
    const existingUser = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.email, email.toLowerCase()))
      .limit(1)

    // Hash first, so an existing email takes as long to answer as a new one.
    const passwordHash = await hashPassword(password)

    // Answer exactly as for a new account, so signup cannot be used to find out who is
    // registered. The owner gets an email telling them they already have an account.
    if (existingUser.length > 0) {
      logger.info('Signup attempt with existing email')
      const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
      const { html, text } = getAccountExistsEmailHtml(appUrl)
      await sendEmail({ to: existingUser[0].email, subject: 'You already have a GuideMeCoach account', html, text })
      return NextResponse.json(signupAccepted(email.toLowerCase(), name.trim()), { status: 201 })
    }

    // Generate email verification token
    const verificationToken = crypto.randomBytes(32).toString('hex')
    const hashedToken = crypto.createHash('sha256').update(verificationToken).digest('hex')
    const tokenExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000) // 24 hours

    // Create user
    const newUser = await db
      .insert(users)
      .values({
        email: email.toLowerCase(),
        name: name.trim(),
        passwordHash,
        emailVerified: false,
        emailVerificationToken: hashedToken,
        emailVerificationTokenExpiry: tokenExpiry,
      })
      .returning()

    // Send verification email
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
    const { html, text } = getVerificationEmailHtml(verificationToken, appUrl)

    await sendEmail({
      to: newUser[0].email,
      subject: 'Verify Your Email - GuideMeCoach',
      html,
      text,
    })

    // Do NOT create an authenticated session until the email is verified.
    // This prevents unverified accounts from accessing protected areas.
    const response = NextResponse.json(signupAccepted(newUser[0].email, newUser[0].name ?? ''), { status: 201 })

    logger.info('User signup successful', { userId: newUser[0].id })
    return response
  } catch (error) {
    if (error instanceof z.ZodError) {
      logger.warn('Signup validation failed', { errors: error.issues })
      return NextResponse.json(
        {
          error: 'Validation failed',
          issues: error.issues.map(i => ({ path: i.path.join('.'), message: i.message })),
        },
        { status: 400 }
      )
    }

    logger.error('Signup error', error as Error)
    return NextResponse.json(
      { error: 'Failed to create account' },
      { status: 500 }
    )
  }
}
