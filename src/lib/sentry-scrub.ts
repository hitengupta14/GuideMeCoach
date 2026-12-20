import type { ErrorEvent } from '@sentry/nextjs'

const EMAIL = /\b[\w.+-]+@[\w.-]+\.\w+\b/g
const withoutQuery = (url: string) => url.split('?')[0]

// This app holds health data, so only these fields may leave with an error report.
const SAFE_CONTEXT = new Set([
  'name', 'requestId', 'method', 'path', 'durationMs', 'eventId', 'eventType', 'orderId',
  'paymentId', 'razorpayPaymentId', 'planType', 'checked', 'activated', 'rejected', 'failed',
  'webhooksNeedingAttention',
])

/** Removes personal and health data before an error leaves our systems. */
export function scrubEvent(event: ErrorEvent): ErrorEvent | null {
  if (process.env.NODE_ENV === 'development') return null

  if (event.request) {
    const { method, url } = event.request
    event.request = { method, url: url ? withoutQuery(url) : undefined }
  }
  delete event.user
  delete event.extra

  const custom = event.contexts?.custom
  if (custom) {
    event.contexts!.custom = Object.fromEntries(
      Object.entries(custom).filter(([key]) => SAFE_CONTEXT.has(key))
    )
  }

  if (event.message) event.message = event.message.replace(EMAIL, '[email]')
  for (const exception of event.exception?.values ?? []) {
    exception.value = exception.value?.replace(EMAIL, '[email]')
  }
  // Console messages can contain anything, so they are left out.
  event.breadcrumbs = event.breadcrumbs
    ?.filter((b) => b.category !== 'console')
    .map((b) => ({
      ...b,
      data: {
        method: b.data?.method,
        status_code: b.data?.status_code,
        url: typeof b.data?.url === 'string' ? withoutQuery(b.data.url) : undefined,
      },
    }))
  return event
}
