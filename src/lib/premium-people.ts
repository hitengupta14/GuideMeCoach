import 'server-only'

import { and, asc, eq, gt, ilike, isNull, lte, or, sql } from 'drizzle-orm'
import { db } from '@/db'
import { entitlements, users } from '@/db/schema'
import { MAX_PAGE_SIZE } from '@/lib/pagination'

/**
 * People with Premium now, from active entitlements, one page at a time (ADM-03, PERF-02).
 * Used by the Billing page and /api/admin/subscriptions. Search matches name or email; the
 * counts cover everyone, not just the page.
 */
export async function listPremiumPeople(options: { search?: string; page?: number; pageSize?: number; now?: Date } = {}) {
  const now = options.now ?? new Date()
  const size = Math.min(Math.max(options.pageSize ?? 25, 1), MAX_PAGE_SIZE)
  const page = Math.max(options.page ?? 1, 1)
  const active = and(
    eq(entitlements.feature, 'premium'),
    lte(entitlements.startsAt, now),
    or(isNull(entitlements.endsAt), gt(entitlements.endsAt, now))
  )
  const term = options.search?.trim().slice(0, 100)
  const matches = term
    ? or(ilike(users.email, `%${term.replace(/[%_\\]/g, '\\$&')}%`), ilike(users.name, `%${term.replace(/[%_\\]/g, '\\$&')}%`))
    : undefined

  const [rows, [counts]] = await Promise.all([
    db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        subscriptionEndsAt: entitlements.endsAt,
        source: entitlements.source,
        status: users.status,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(entitlements)
      .innerJoin(users, eq(users.id, entitlements.userId))
      .where(and(active, matches))
      .orderBy(asc(entitlements.endsAt), asc(users.id))
      .limit(size)
      .offset((page - 1) * size),
    db
      .select({
        total: sql<number>`count(*)::int`,
        matching: term ? sql<number>`count(*) filter (where ${matches})::int` : sql<number>`count(*)::int`,
        paid: sql<number>`count(*) filter (where ${entitlements.source} <> 'admin_grant' and ${users.status} = 'active')::int`,
        granted: sql<number>`count(*) filter (where ${entitlements.source} = 'admin_grant')::int`,
        blocked: sql<number>`count(*) filter (where ${users.status} = 'blocked')::int`,
      })
      .from(entitlements)
      .innerJoin(users, eq(users.id, entitlements.userId))
      .where(active),
  ])

  return {
    users: rows.map((u) => ({ ...u, isPremium: true as const })),
    page,
    pageSize: size,
    matching: counts?.matching ?? 0,
    hasMore: page * size < (counts?.matching ?? 0),
    stats: {
      totalPremiumUsers: counts?.total ?? 0,
      activeSubscriptions: counts?.paid ?? 0,
      grantedPremiumUsers: counts?.granted ?? 0,
      expiredSubscriptions: 0,
      blockedPremiumUsers: counts?.blocked ?? 0,
    },
  }
}
