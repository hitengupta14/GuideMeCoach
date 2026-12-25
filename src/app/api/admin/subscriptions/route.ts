import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-auth'
import { withApiTelemetry } from '@/lib/api-telemetry'
import { listPremiumPeople } from '@/lib/premium-people'

/**
 * People with Premium now, from active entitlements (ADM-03), a page at a time (PERF-02):
 * ?page= (from 1), ?limit= (at most 50, default 25), ?search= (name or email).
 * The response keeps data.users and data.stats; stats cover everyone, not just the page.
 */
export const GET = withApiTelemetry(
  async (request: NextRequest) => {
    const admin = await requireAdmin(request, { permission: 'canManageSubscriptions' })
    if (admin instanceof NextResponse) return admin

    const params = request.nextUrl.searchParams
    const result = await listPremiumPeople({
      search: params.get('search') ?? undefined,
      page: Number.parseInt(params.get('page') ?? '1', 10) || 1,
      pageSize: Number.parseInt(params.get('limit') ?? '25', 10) || 25,
    })
    return NextResponse.json({
      success: true,
      data: {
        users: result.users,
        stats: result.stats,
        pagination: { page: result.page, pageSize: result.pageSize, matching: result.matching, hasMore: result.hasMore },
      },
    })
  },
  { name: 'admin.subscriptions.list' }
)
