import { NextRequest, NextResponse } from 'next/server'
import { jwtVerify } from 'jose'
import { isAdminUser, isOpenDuringMaintenance, maintenanceOn } from '@/lib/maintenance'

const publicPaths = [
  '/',
  '/auth/login',
  '/auth/signup',
  '/auth/reset-password',
  '/auth/resend-verification',
  '/auth/verified',
  '/pricing',
  '/privacy',
  '/terms',
  '/medical-disclaimer',
  '/exercises',
  '/muscles',
  '/body-map',
  '/wearables',
  '/unsubscribe',
  '/maintenance',
]

const profileGateAllowedPaths = [
  '/profile',
  '/auth',
  '/privacy',
  '/terms',
  '/medical-disclaimer',
  '/unsubscribe',
  '/maintenance',
]

function isPublicPathname(pathname: string): boolean {
  return publicPaths.some((path) => {
    if (path === '/') return pathname === '/'
    return pathname === path || pathname.startsWith(`${path}/`)
  })
}

function isProfileGateAllowed(pathname: string): boolean {
  return profileGateAllowedPaths.some((path) => {
    if (path === '/auth') return pathname.startsWith('/auth/')
    return pathname === path || pathname.startsWith(`${path}/`)
  })
}

/** The signed-in person's id from the session cookie or a Bearer token, if it verifies. */
async function sessionUserId(token: string | undefined): Promise<string | null> {
  if (!token) return null

  const jwtSecret = process.env.JWT_SECRET
  if (!jwtSecret) {
    // Fail closed if misconfigured.
    return null
  }

  const secretKey = new TextEncoder().encode(jwtSecret)
  const verified = await jwtVerify(token, secretKey).catch(() => null)
  if (!verified) return null
  const userId = (verified.payload as { userId?: unknown }).userId
  return typeof userId === 'string' ? userId : ''
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const isProd = process.env.NODE_ENV === 'production'
  
  const requestId =
    request.headers.get('x-request-id') ||
    (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`)

  // Propagate request ID to downstream handlers (API routes, pages, etc.)
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-request-id', requestId)

  // Never redirect API routes from middleware; route handlers should own auth + error shapes.
  const isApiRoute = pathname.startsWith('/api/')
  const isStateChangingMethod = !['GET', 'HEAD', 'OPTIONS'].includes(request.method)

  const isPublicPath = isPublicPathname(pathname)
  
  const cookieUserId = await sessionUserId(request.cookies.get('session')?.value)
  const sessionValid = cookieUserId !== null
  const hasRefreshToken = Boolean(request.cookies.get('refresh_token')?.value)
  const profileComplete = request.cookies.get('profile_complete')?.value === '1'
  const canBypassProfileGate = isProfileGateAllowed(pathname)

  // Maintenance mode (ADM-02): everyone but admins sees the maintenance page, and the API
  // answers 503, except for sign-in, webhooks, jobs and the other paths that must keep working.
  if (!isOpenDuringMaintenance(pathname) && (await maintenanceOn())) {
    const bearer = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]
    const userId = cookieUserId || (await sessionUserId(bearer))
    if (!(userId && (await isAdminUser(userId)))) {
      const res = isApiRoute
        ? NextResponse.json(
            { success: false, error: 'GuideMeCoach is down for maintenance. Try again shortly.', code: 'MAINTENANCE' },
            { status: 503 }
          )
        : NextResponse.rewrite(new URL('/maintenance', request.url))
      res.headers.set('Retry-After', '300')
      res.headers.set('x-request-id', requestId)
      return res
    }
  }

  // Redirect to login if accessing protected route without session
  // If the access token is expired but a refresh token exists, let the request through
  // so the client can refresh seamlessly (session endpoint will rotate cookies).
  if (!isApiRoute && !isPublicPath && !sessionValid && !hasRefreshToken) {
    const url = request.nextUrl.clone()
    url.pathname = '/auth/login'
    // Keep query param name consistent with the web auth screens.
    url.searchParams.set('redirect', request.nextUrl.pathname + request.nextUrl.search)
    const res = NextResponse.redirect(url)
    res.headers.set('x-request-id', requestId)
    return res
  }

  // Redirect to Today if accessing auth pages with active session
  if (!isApiRoute && sessionValid && pathname.startsWith('/auth/')) {
    const url = request.nextUrl.clone()
    url.pathname = profileComplete ? '/today' : '/profile'
    const res = NextResponse.redirect(url)
    res.headers.set('x-request-id', requestId)
    return res
  }

  // Enforce profile completion for authenticated users
  if (!isApiRoute && sessionValid && !profileComplete && !canBypassProfileGate) {
    const url = request.nextUrl.clone()
    url.pathname = '/profile'
    url.searchParams.set('onboarding', '1')
    const res = NextResponse.redirect(url)
    res.headers.set('x-request-id', requestId)
    return res
  }

  // CSRF protection for cookie-authenticated API requests.
  // - Only enforce on state-changing requests.
  // - Only enforce when the browser is using the session cookie (not Bearer auth).
  if (isApiRoute && isStateChangingMethod) {
    const authHeader = request.headers.get('authorization') || ''
    const hasBearer = authHeader.startsWith('Bearer ')
    const hasSessionCookie = Boolean(request.cookies.get('session')?.value)

    if (hasSessionCookie && !hasBearer) {
      const csrfCookie = request.cookies.get('csrf-token')?.value
      const csrfHeader = request.headers.get('x-csrf-token')

      if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
        const res = NextResponse.json(
          { error: 'Invalid CSRF token' },
          { status: 403 }
        )
        res.headers.set('x-request-id', requestId)
        return res
      }
    }
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } })
  
  // Set security headers
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('X-Frame-Options', 'DENY')
  response.headers.set('X-XSS-Protection', '1; mode=block')
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  response.headers.set('x-request-id', requestId)

  if (isProd) {
    // HSTS (only meaningful over HTTPS)
    response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload')

    // Permissions Policy
    response.headers.set(
      'Permissions-Policy',
      [
        'geolocation=()',
        'microphone=()',
        'camera=()',
        'usb=()',
        'magnetometer=()',
        'gyroscope=()',
        'accelerometer=()',
        // Razorpay's checkout frame may use the Payment Request API (some UPI and card wallets).
        'payment=(self "https://api.razorpay.com")',
      ].join(', ')
    )

    // Content Security Policy. Lists the outside services the browser may reach.
    // Scripts still allow inline code: Next.js 14 adds inline scripts to every page, and the
    // alternative (a per-request nonce) would stop every page from being cached. See SEC-13.
    const csp = [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "form-action 'self' https://accounts.google.com",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data: https:",
      "style-src 'self' 'unsafe-inline' https:",
      "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com",
      "frame-src 'self' https://*.razorpay.com https://www.youtube-nocookie.com https://accounts.google.com",
      `connect-src 'self' https://*.razorpay.com https://accounts.google.com${SENTRY_ORIGIN ? ` ${SENTRY_ORIGIN}` : ''}`,
      "media-src 'self' blob: https:",
      'upgrade-insecure-requests',
    ].join('; ')
    response.headers.set('Content-Security-Policy', csp)
  }

  return response
}

// Error reports from the browser go to the Sentry host in the public DSN, and nowhere else.
function originOf(url: string | undefined): string | null {
  try {
    return url ? new URL(url).origin : null
  } catch {
    return null
  }
}
const SENTRY_ORIGIN = originOf(process.env.NEXT_PUBLIC_SENTRY_DSN)

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
