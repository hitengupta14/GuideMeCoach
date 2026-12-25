'use client'

import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}

/**
 * True in the browser after hydration, false on the server and during hydration. A date shown in
 * the person's own time zone and language must wait for it: the server runs in UTC with its own
 * locale, so formatting there and again in the browser gives different text (React error 418).
 */
export function useIsClient(): boolean {
  return useSyncExternalStore(subscribe, () => true, () => false)
}

/** A time in the person's own time zone and language, rendered once the page is in the browser. */
export function LocalTime({
  iso,
  options,
  fallback = '',
}: {
  iso: string
  options: Intl.DateTimeFormatOptions
  /** Shown on the server and for the first browser render. */
  fallback?: string
}) {
  const client = useIsClient()
  return <time dateTime={iso}>{client ? new Date(iso).toLocaleString(undefined, options) : fallback}</time>
}
