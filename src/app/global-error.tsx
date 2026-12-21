'use client'

// Shown only when the root layout itself fails, so it brings its own <html> and plain styles.
import { useEffect } from 'react'
import { reportError } from '@/lib/error-reporter'

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError({ message: 'Root layout crashed', error, context: { digest: error.digest } })
    const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN
    if (!dsn) return
    // The layout that normally starts reporting did not render; start it here (it sends the queued report).
    import('@/lib/sentry-client')
      .then(({ startErrorReporting }) => startErrorReporting(dsn))
      .catch(() => {})
  }, [error])

  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', margin: 0, background: '#fff', color: '#111827' }}>
        <main style={{ maxWidth: 480, margin: '15vh auto', padding: '0 24px' }}>
          <h1 style={{ fontSize: 24, marginBottom: 12 }}>Something went wrong</h1>
          <p style={{ lineHeight: 1.5, marginBottom: 24 }}>
            The page could not load. Your data is safe. Please try again, or go back to the home page.
          </p>
          <div style={{ display: 'flex', gap: 12 }}>
            <button
              type="button"
              onClick={reset}
              style={{ padding: '10px 18px', borderRadius: 8, border: 0, background: '#1d4ed8', color: '#fff', fontSize: 16, cursor: 'pointer' }}
            >
              Try again
            </button>
            {/* A full page load on purpose: the app's own layout is what failed. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" style={{ padding: '10px 18px', color: '#1d4ed8', fontSize: 16 }}>
              Home page
            </a>
          </div>
        </main>
      </body>
    </html>
  )
}
