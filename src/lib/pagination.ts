/**
 * Page sizes and cursors for list endpoints (PERF-02).
 *
 * Every list caps its page size (the performance budget is 50 items). Lists that grow without
 * end use a cursor: the last item's date and id, so a page stays stable when new items arrive
 * and nothing is skipped or repeated between pages.
 */

import { and, eq, lt, gt, or, type SQL } from 'drizzle-orm'
import type { PgColumn } from 'drizzle-orm/pg-core'

export const MAX_PAGE_SIZE = 50

/** Reads ?limit=, keeping it between 1 and max (default when missing or not a number). */
export function pageSize(params: URLSearchParams, defaultSize = 20, max = MAX_PAGE_SIZE): number {
  const raw = Number.parseInt(params.get('limit') ?? '', 10)
  if (!Number.isFinite(raw)) return Math.min(defaultSize, max)
  return Math.min(Math.max(raw, 1), max)
}

/** Reads ?offset= as a whole number of at least 0. */
export function pageOffset(params: URLSearchParams): number {
  const raw = Number.parseInt(params.get('offset') ?? '', 10)
  return Number.isFinite(raw) && raw > 0 ? Math.min(raw, 100_000) : 0
}

export type Cursor = { at: Date; id: string }

export function encodeCursor(at: Date | string | null | undefined, id: string): string | null {
  if (!at) return null
  return Buffer.from(`${new Date(at).toISOString()}|${id}`).toString('base64url')
}

/** Undefined when there is no cursor; null when it is malformed (answer 400). */
export function decodeCursor(value: string | null): Cursor | undefined | null {
  if (!value) return undefined
  const [iso, id] = Buffer.from(value, 'base64url').toString('utf8').split('|')
  const at = new Date(iso ?? '')
  if (Number.isNaN(at.getTime()) || !/^[0-9a-f-]{36}$/i.test(id ?? '')) return null
  return { at, id }
}

/** Rows after the cursor, for a list ordered by (date, id) newest first (or oldest first). */
export function afterCursor(dateColumn: PgColumn, idColumn: PgColumn, cursor: Cursor, direction: 'desc' | 'asc' = 'desc'): SQL {
  const past = direction === 'desc' ? lt : gt
  return or(past(dateColumn, cursor.at), and(eq(dateColumn, cursor.at), past(idColumn, cursor.id)))!
}

/**
 * Fetch one more row than the page size, then call this: it trims the extra row and says
 * whether there is another page, with the cursor to get it.
 */
export function pageOf<T>(rows: T[], size: number, cursorOf: (row: T) => string | null) {
  const hasMore = rows.length > size
  const items = hasMore ? rows.slice(0, size) : rows
  const last = items[items.length - 1]
  return { items, hasMore, nextCursor: hasMore && last ? cursorOf(last) : null }
}
