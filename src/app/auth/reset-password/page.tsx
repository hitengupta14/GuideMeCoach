'use client'

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { csrfFetch } from '@/lib/csrf-client'

function ResetPasswordContent() {
  const [step, setStep] = useState<'request' | 'reset'>('request')
  const [email, setEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [token, setToken] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const router = useRouter()
  const searchParams = useSearchParams()

  useEffect(() => {
    const tokenParam = searchParams.get('token')
    if (tokenParam) {
      setToken(tokenParam)
      setStep('reset')
    }
  }, [searchParams])

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      const response = await csrfFetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })

      const data = await response.json()

      if (!response.ok) {
        setError(data.error || 'Failed to send reset email')
        return
      }

      setSuccess(true)
    } catch (err) {
      setError('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

	  const handleResetPassword = async (e: React.FormEvent) => {
	    e.preventDefault()
	    setError(null)

	    if (!token) {
	      setError('Invalid or missing reset token')
	      return
	    }

	    if (newPassword !== confirmPassword) {
	      setError('Passwords do not match')
	      return
	    }

    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters')
      return
    }

    setLoading(true)

	    try {
	      const response = await csrfFetch('/api/auth/reset-password', {
	        method: 'PUT',
	        headers: { 'Content-Type': 'application/json' },
	        body: JSON.stringify({ token, password: newPassword, confirmPassword }),
	      })

      const data = await response.json()

      if (!response.ok) {
        setError(data.error || 'Failed to reset password')
        return
      }

      setSuccess(true)
      setTimeout(() => {
        router.push('/auth/login')
      }, 2000)
    } catch (err) {
      setError('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  if (step === 'request') {
    if (success) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-raised py-12 px-4">
          <div className="bg-surface border border-line p-6 sm:p-8 rounded-2xl shadow-xl text-center max-w-md w-full">
            <h2 className="text-2xl font-bold text-fg mb-2">Check your email</h2>
            <p className="text-muted mb-4">
              If an account exists with that email, you'll receive a password reset link.
            </p>
            <p className="text-sm text-muted">(In dev mode, check the console for the link)</p>
            <div className="mt-6">
              <Link href="/auth/login" className="text-action hover:underline font-semibold">
                Back to login
              </Link>
            </div>
          </div>
        </div>
      )
    }

    return (
      <div className="min-h-screen flex items-center justify-center bg-raised py-12 px-4">
        <div className="bg-surface border border-line rounded-2xl shadow-xl p-6 sm:p-8 w-full max-w-md">
          <h1 className="text-2xl sm:text-3xl font-bold text-fg mb-2">Reset password</h1>
          <p className="text-muted mb-6">Enter your email to receive a reset link</p>

          {error && (
            <div className="mb-4 rounded-xl border border-danger/50 bg-danger/10 p-4">
              <p className="text-danger text-sm">{error}</p>
            </div>
          )}

          <form onSubmit={handleRequestReset} className="space-y-4">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-fg mb-1">
                Email
              </label>
              <input
                type="email"
                id="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                className="w-full px-4 py-2 border border-line rounded-lg bg-surface text-fg"
                placeholder="you@example.com"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-action-fill text-on-action py-3 rounded-lg font-semibold hover:bg-action-fill/90 transition disabled:opacity-50"
            >
              {loading ? 'Sending...' : 'Send Reset Link'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-muted">
            Remember your password?{' '}
            <Link href="/auth/login" className="text-action hover:underline font-medium">
              Login
            </Link>
          </p>
        </div>
      </div>
    )
  }

  // Reset step
  if (success) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-raised py-12 px-4">
        <div className="bg-surface border border-line p-6 sm:p-8 rounded-2xl shadow-xl text-center max-w-md w-full">
          <h2 className="text-2xl font-bold text-fg mb-2">Password reset</h2>
          <p className="text-muted mb-4">Your password has been successfully reset.</p>
          <p className="text-sm text-muted">Redirecting to login...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-raised py-12 px-4">
      <div className="bg-surface border border-line rounded-2xl shadow-xl p-6 sm:p-8 w-full max-w-md">
        <h1 className="text-2xl sm:text-3xl font-bold text-fg mb-2">Set new password</h1>
        <p className="text-muted mb-6">Enter your new password</p>

        {error && (
          <div className="mb-4 rounded-xl border border-danger/50 bg-danger/10 p-4">
            <p className="text-danger text-sm">{error}</p>
          </div>
        )}

        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-fg mb-1">
              New Password
            </label>
            <input
              type="password"
              id="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              autoComplete="new-password"
              className="w-full px-4 py-2 border border-line rounded-lg bg-surface text-fg"
              placeholder="At least 8 characters"
            />
          </div>

          <div>
            <label htmlFor="confirmPassword" className="block text-sm font-medium text-fg mb-1">
              Confirm Password
            </label>
            <input
              type="password"
              id="confirmPassword"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              autoComplete="new-password"
              className="w-full px-4 py-2 border border-line rounded-lg bg-surface text-fg"
              placeholder="Repeat your password"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-action-fill text-on-action py-3 rounded-lg font-semibold hover:bg-action-fill/90 transition disabled:opacity-50"
          >
            {loading ? 'Resetting...' : 'Reset Password'}
          </button>
        </form>
      </div>
    </div>
  )
}
export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center h-screen bg-raised text-fg">Loading...</div>}>
      <ResetPasswordContent />
    </Suspense>
  )
}
