import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-auth'
import { withApiTelemetry } from '@/lib/api-telemetry'
import { getDashboardStats } from '@/lib/admin-stats'

export const GET = withApiTelemetry(
  async (request: NextRequest) => {
    const admin = await requireAdmin(request, { permission: 'canViewAnalytics' })
    if (admin instanceof NextResponse) return admin
    return NextResponse.json({ success: true, stats: await getDashboardStats() })
  },
  { name: 'admin.dashboard.stats' }
)
