/**
 * Connects the logger to Sentry without importing Sentry, which would add it to every page.
 * Held on globalThis because the server bundles startup code and routes separately.
 */
export type ErrorReport = { message: string; error?: unknown; context?: Record<string, unknown> }
type Store = { send?: (report: ErrorReport) => void; waiting: ErrorReport[] }

const store = ((globalThis as any).__errorReporter ??= { waiting: [] }) as Store

export function setErrorReporter(send: (report: ErrorReport) => void) {
  store.send = send
  store.waiting.splice(0).forEach(send)
}

export function reportError(report: ErrorReport) {
  if (store.send) store.send(report)
  // Keep early errors until reporting has loaded, but never without limit.
  else if (store.waiting.length < 20) store.waiting.push(report)
}
