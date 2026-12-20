// Browser error reporting, loaded after the page is ready. See components/ErrorReporting.tsx.
// Session replay is off on purpose: pages show health information.
import { captureException, captureMessage, init } from '@sentry/nextjs'
import { setErrorReporter } from './error-reporter'
import { scrubEvent } from './sentry-scrub'

export function startErrorReporting(dsn: string) {
  init({
    dsn,
    environment: process.env.NODE_ENV,
    release: process.env.NEXT_PUBLIC_APP_VERSION,
    tracesSampleRate: 0,
    sendDefaultPii: false,
    ignoreErrors: ['Network request failed', 'NetworkError', 'Failed to fetch', 'Load failed'],
    beforeSend: scrubEvent,
  })
  setErrorReporter(({ message, error, context }) => {
    const details = { tags: { message }, contexts: { custom: context } }
    if (error) captureException(error, details)
    else captureMessage(message, { ...details, level: 'error' })
  })
}
