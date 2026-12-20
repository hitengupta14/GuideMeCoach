'use client'

import { useEffect } from 'react'

export function ErrorReporting() {
  useEffect(() => {
    const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN
    if (!dsn) return
    import('@/lib/sentry-client')
      .then(({ startErrorReporting }) => startErrorReporting(dsn))
      .catch(() => {}) // a blocked or failed download must never break the page
  }, [])
  return null
}
