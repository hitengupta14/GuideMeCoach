import type { Instrumentation } from 'next'

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('../sentry.server.config')
    // Not awaited: the check only logs, and must never delay start-up.
    void import('./lib/schema-check').then((m) => m.warnIfDatabaseIsBehind())
  }
}

// Reports errors thrown while rendering pages or running route handlers on the server (Next 15+).
export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { captureRequestError } = await import('@sentry/nextjs')
  captureRequestError(...args)
}
