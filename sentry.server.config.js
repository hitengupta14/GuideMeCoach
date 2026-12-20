// Starts error reporting on the server. Loaded by src/instrumentation.ts.
import * as Sentry from '@sentry/nextjs'
import { setErrorReporter } from './src/lib/error-reporter'
import { scrubEvent } from './src/lib/sentry-scrub'

const dsn = process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: process.env.VERCEL_ENV || process.env.NODE_ENV,
  release: process.env.NEXT_PUBLIC_APP_VERSION,
  tracesSampleRate: 0.1,
  sendDefaultPii: false,
  beforeSend: scrubEvent,
})

setErrorReporter(({ message, error, context }) => {
  const details = { tags: { message }, contexts: { custom: context } }
  if (error) Sentry.captureException(error, details)
  else Sentry.captureMessage(message, { ...details, level: 'error' })
})
