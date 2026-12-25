import { NextRequest, NextResponse } from 'next/server'
import { and, eq, gt, isNull, lte, or } from 'drizzle-orm'
import { db } from '@/db'
import { entitlements, users } from '@/db/schema'
import { requireAdmin } from '@/lib/admin-auth'
import { withApiTelemetry } from '@/lib/api-telemetry'

/**
 * People with Premium now, from active entitlements (ADM-03). The old version read the
 * users.isPremium flag, which also counted free grants and missed expiry.
 */
export const GET = withApiTelemetry(
  async (request: NextRequest) => {
    const admin = await requireAdmin(request, { permission: 'canManageSubscriptions' })
    if (admin instanceof NextResponse) return admin

    const now = new Date()
    const rows = await db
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
      .where(
        and(
          eq(entitlements.feature, 'premium'),
          lte(entitlements.startsAt, now),
          or(isNull(entitlements.endsAt), gt(entitlements.endsAt, now))
        )
      )

    const premiumUsers = rows.map((u) => ({ ...u, isPremium: true }))
    return NextResponse.json({
      success: true,
      data: {
        users: premiumUsers,
        stats: {
          totalPremiumUsers: premiumUsers.length,
          activeSubscriptions: premiumUsers.filter((u) => u.source !== 'admin_grant' && u.status === 'active').length,
          grantedPremiumUsers: premiumUsers.filter((u) => u.source === 'admin_grant').length,
          expiredSubscriptions: 0,
          blockedPremiumUsers: premiumUsers.filter((u) => u.status === 'blocked').length,
        },
      },
    })
  },
  { name: 'admin.subscriptions.list' }
)
