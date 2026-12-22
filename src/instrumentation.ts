import type { Instrumentation } from 'next'

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('../sentry.server.config')
    const { migrateDatabase } = await import('./db/migrate')
    await migrateDatabase()
  }
}

// Reports errors thrown while rendering pages or running route handlers on the server (Next 15+).
export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { captureRequestError } = await import('@sentry/nextjs')
  captureRequestError(...args)
}
