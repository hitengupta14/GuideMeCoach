'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import Image from 'next/image'
import { csrfFetch } from '@/lib/csrf-client'

function sanitizeRedirectPath(raw: string | null): string | null {
  if (!raw) return null
  const candidate = raw.trim()
  if (!candidate) return null
  if (candidate.includes('\\')) return null

  try {
    const url = new URL(candidate, window.location.origin)
    if (url.origin !== window.location.origin) return null

    const path = url.pathname + url.search + url.hash
    if (!path.startsWith('/')) return null
    if (path.startsWith('//')) return null
    return path
  } catch {
    return null
  }
}

// Errors the Google sign-in callback can send back in the address.
const GOOGLE_ERRORS: Record<string, string> = {
  google_email_missing: 'Google did not share an email address. Please try another sign-in method.',
  google_email_unverified: 'Google has not verified this email address, so it cannot sign in to an existing account.',
  account_inactive: 'This account is not active. Please contact support.',
}

export default function LoginForm() {
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null)
  const [banner, setBanner] = useState<{ title: string; body: string } | null>(null)
  const [redirectPath, setRedirectPath] = useState('/today')
  const router = useRouter()
  const queryClient = useQueryClient()

  useEffect(() => {
    // Check for registered param
    const params = new URLSearchParams(window.location.search)
    const registered = params.get('registered')
    const verify = params.get('verify')
    const redirect = sanitizeRedirectPath(params.get('redirect'))
    
    if (verify) {
      setBanner({
        title: 'Email verified',
        body: 'Your email is verified. Log in to continue.',
      })
    } else if (registered) {
      setBanner({
        title: 'Account created',
        body: 'Check your email for the verification link (or console in dev mode). After verifying, you can log in.',
      })
    }

    const googleError = params.get('error')
    if (googleError && GOOGLE_ERRORS[googleError]) setError(GOOGLE_ERRORS[googleError])

    // Store redirect path for after login
    if (redirect) {
      setRedirectPath(redirect)
    }
  }, [])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setUnverifiedEmail(null)
    setLoading(true)

    try {
      const response = await csrfFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include', // Important: Include cookies
        body: JSON.stringify(formData),
      })

      const data = await response.json()

      if (!response.ok) {
        // Show validation errors if available
        if (data.issues) {
          setError(data.issues.map((i: any) => i.message).join(', '))
        } else if (data.code === 'EMAIL_NOT_VERIFIED') {
          setError(data.error || 'Please verify your email before logging in')
          setUnverifiedEmail(data.email || formData.email)
        } else {
          setError(data.error || 'Login failed')
        }
        return
      }

      // Determine redirect path
      let finalRedirect = redirectPath
      
      // If requested path was /admin but user is not admin, redirect to Today
      if (redirectPath.includes('/admin') && !data.data?.user?.isAdmin) {
        console.warn('[LoginForm] User not admin, redirecting to Today instead')
        finalRedirect = '/today'
      }

      // Cached answers belong to whoever was here before, often "signed out" (lib/session-user.ts).
      await queryClient.resetQueries()
      router.push(finalRedirect)
    } catch (err) {
      setError('Network error. Please try again.')
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-raised py-12 px-4">
      <div className="w-full max-w-md">
        {banner && (
          <div className="mb-4 rounded-xl border border-success/50 bg-success/10 p-4">
            <p className="text-success text-sm font-semibold mb-1">
              {banner.title}
            </p>
            <p className="text-success text-xs">
              {banner.body}
            </p>
          </div>
        )}

        <div className="rounded-2xl border border-line bg-surface shadow-xl p-6 sm:p-8">
          <div className="flex justify-center mb-4">
            <p className="flex items-center gap-2.5">
              <Image src="/brand/guidemecoach-mark.svg" alt="" width={32} height={32} className="h-8 w-8" />
              <span className="font-display text-xl font-bold text-fg">GuideMeCoach</span>
            </p>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-fg mb-2">Log in</h1>
          <p className="text-muted mb-6">Welcome back to GuideMeCoach</p>

          {error && (
            <div role="alert" className="mb-4 rounded-xl border border-danger/50 bg-danger/10 p-4">
              <p className="text-danger text-sm">{error}</p>
              {unverifiedEmail ? (
                <p className="mt-2 text-sm">
                  <Link
                    href={`/auth/resend-verification?email=${encodeURIComponent(unverifiedEmail)}`}
                    className="text-action hover:underline font-semibold"
                  >
                    Resend verification email
                  </Link>
                </p>
              ) : null}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-fg mb-1">
                Email
              </label>
              <input
                type="email"
                id="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                required
                autoComplete="email"
                className="w-full px-4 py-2 border border-line rounded-lg bg-surface text-fg"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-fg mb-1">
                Password
              </label>
              <input
                type="password"
                id="password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                required
                autoComplete="current-password"
                className="w-full px-4 py-2 border border-line rounded-lg bg-surface text-fg"
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-action-fill text-on-action py-2.5 rounded-lg font-semibold hover:bg-action-fill/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Logging in...' : 'Log in'}
            </button>
          </form>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center" aria-hidden="true">
              <div className="w-full border-t border-line" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-surface px-3 text-sm text-muted">or</span>
            </div>
          </div>

          <a
            href="/api/auth/google/start"
            className="w-full inline-flex items-center justify-center gap-2 bg-surface border border-line text-fg py-2.5 rounded-lg font-semibold hover:bg-line transition-colors"
          >
            <span>Continue with Google</span>
          </a>

          <p className="mt-6 text-center text-muted">
            Don&apos;t have an account?{' '}
            <Link href="/auth/signup" className="text-action hover:underline font-semibold">
              Sign up now
            </Link>
          </p>

          <p className="text-center text-sm text-muted mt-4">
            <Link href="/auth/reset-password" className="hover:underline">
              Forgot your password?
            </Link>
          </p>

          <p className="text-center text-muted text-xs mt-4">
            <Link href="/" className="hover:underline">
              Back to Home
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
