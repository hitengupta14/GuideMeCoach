const DAY_MS = 24 * 60 * 60 * 1000

/** The moment `days` days before now. Server pages call this once per request to set report windows. */
export function daysAgo(days: number): Date {
  return new Date(Date.now() - days * DAY_MS)
}
