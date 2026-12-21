'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'

type Status = 'idle' | 'connecting' | 'success' | 'error'

function FitbitWearablesCallbackInner() {
  const searchParams = useSearchParams()
  const code = searchParams?.get('code')
  const state = searchParams?.get('state')
  const oauthError = searchParams?.get('error')

  const [status, setStatus] = useState<Status>('idle')
  const [message, setMessage] = useState<string>('')

  const deepLink = useMemo(() => `guidemecoach://wearables?provider=fitbit&connected=1`, [])

  useEffect(() => {
    if (oauthError) {
      setStatus('error')
      setMessage(oauthError)
      return
    }
    if (!code || !state) return

    let cancelled = false
    const run = async () => {
      setStatus('connecting')
      setMessage('Connecting Fitbit…')
      try {
        const res = await fetch('/api/v1/wearables/connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ provider: 'fitbit', authCode: code, state }),
        })
        const json = await res.json().catch(() => null)
        if (!res.ok || !json?.success) {
          throw new Error(json?.error || 'Failed to connect Fitbit')
        }

        if (cancelled) return
        setStatus('success')
        setMessage('Fitbit connected. Returning to the app…')

        // Attempt to return to the mobile app (no-op on desktop).
        window.location.href = deepLink
      } catch (e) {
        if (cancelled) return
        setStatus('error')
        setMessage(e instanceof Error ? e.message : 'Failed to connect Fitbit')
      }
    }

    run()
    return () => {
      cancelled = true
    }
  }, [code, deepLink, oauthError, state])

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-xl border border-line bg-surface backdrop-blur p-6 shadow-lg">
        <h1 className="text-xl font-bold text-fg">Fitbit Connection</h1>
        <p className="mt-2 text-sm text-muted">
          {status === 'idle' && 'Waiting for Fitbit…'}
          {status === 'connecting' && message}
          {status === 'success' && message}
          {status === 'error' && message}
        </p>

        <div className="mt-6">
          <a
            href={deepLink}
            className="inline-flex w-full items-center justify-center rounded-lg bg-action-fill px-4 py-2 text-on-action font-semibold hover:bg-action-fill/90 transition-colors"
          >
            Return to GuideMeCoach
          </a>
          <p className="mt-2 text-xs text-muted">
            If the app doesn’t open automatically, tap the button above.
          </p>
        </div>
      </div>
    </div>
  )
}

export default function FitbitWearablesCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-xl border border-line bg-surface backdrop-blur p-6 shadow-lg">
            <h1 className="text-xl font-bold text-fg">Fitbit Connection</h1>
            <p className="mt-2 text-sm text-muted">Loading…</p>
          </div>
        </div>
      }
    >
      <FitbitWearablesCallbackInner />
    </Suspense>
  )
}
