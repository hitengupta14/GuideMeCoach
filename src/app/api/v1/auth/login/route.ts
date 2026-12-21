import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { users } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { SignJWT } from 'jose';
import { getJwtSecretKey } from '@/lib/jwt';
import { getPremiumStatus } from '@/lib/entitlements';
import { withApiTelemetry } from '@/lib/api-telemetry';
import { loginSchema } from '@/lib/validations';
import { loginIpRateLimiter, clientIpAddress } from '@/lib/rate-limit';
import { checkPasswordLogin } from '@/lib/password-login';
import { logger } from '@/lib/logger';
import { createRefreshToken, tokenFieldsForClient } from '@/lib/refresh-token';
import { z } from 'zod';

export const runtime = 'nodejs';

async function login(req: NextRequest) {
  try {
    const JWT_SECRET = getJwtSecretKey();
    // Rate limiting
    const rateLimitResult = await loginIpRateLimiter(req);
    if (!rateLimitResult.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many login attempts. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(rateLimitResult.retryAfter) } }
      );
    }

    const body = await req.json();
    const validated = loginSchema.parse(body);
    const { email, password } = validated;

    const check = await checkPasswordLogin(req, email, password);
    if (!check.ok) {
      return NextResponse.json(
        { success: false, error: check.error, ...(check.code ? { code: check.code } : {}), ...(check.email ? { email: check.email } : {}) },
        { status: check.status, ...(check.retryAfter ? { headers: { 'Retry-After': String(check.retryAfter) } } : {}) }
      );
    }

    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        isAdmin: users.isAdmin,
        adminRole: users.adminRole,
      })
      .from(users)
      .where(eq(users.id, check.userId))
      .limit(1);

    // Generate JWT token
    const token = await new SignJWT({ 
      userId: user.id, 
      email: user.email,
      isAdmin: user.isAdmin,
      adminRole: user.adminRole,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(JWT_SECRET);

    // Update last login
    await db.update(users)
      .set({ lastLoginAt: new Date() })
      .where(eq(users.id, user.id));

    const userAgent = req.headers.get('user-agent') || undefined;
    const platform = req.headers.get('x-platform') || undefined;
    const deviceName = req.headers.get('x-device-name') || undefined;
    const appVersion = req.headers.get('x-app-version') || undefined;
    const ipAddress = clientIpAddress(req);

    const refreshToken = await createRefreshToken(
      user.id,
      { userAgent, platform, deviceName, appVersion },
      ipAddress
    );

    const premium = await getPremiumStatus(user.id);

    const response = NextResponse.json({
      success: true,
      data: {
        ...tokenFieldsForClient(req, { token, refreshToken }),
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          isPremium: premium.isPremium,
          isAdmin: user.isAdmin,
          adminRole: user.adminRole,
        },
      },
    });
    
    // Also set cookie-based session for browser clients.
    const isProduction = process.env.NODE_ENV === 'production';

    response.cookies.set('session', token, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      maxAge: 60 * 60, // 1 hour
      path: '/',
    });
    response.cookies.set('refresh_token', refreshToken.token, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60, // 30 days
      path: '/',
    });

    logger.info('v1 login successful', { userId: user.id });
    return response;
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: 'Validation failed',
          issues: error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        },
        { status: 400 }
      );
    }

    console.error('Login error:', error);
    return NextResponse.json(
      { success: false, error: 'Login failed' },
      { status: 500 }
    );
  }
}

const handler = withApiTelemetry(login, { name: 'v1.auth.login', includeUserId: false });

export async function POST(request: NextRequest) {
  return handler(request, { params: Promise.resolve({}) });
}
