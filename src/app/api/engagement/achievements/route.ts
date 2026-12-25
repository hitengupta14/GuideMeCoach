import { NextRequest } from 'next/server'
import { verifySession } from '@/lib/auth-helpers'
import { awardAchievements } from '@/lib/achievements/service'

export const dynamic = 'force-dynamic'

/**
 * GET /api/engagement/achievements: every achievement with progress. Opening it also awards
 * anything already deserved (WRK-04).
 */
export async function GET(req: NextRequest) {
  try {
    const userId = await verifySession(req)
    if (!userId) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const { achievements, newlyEarned } = await awardAchievements(userId)
    const earned = achievements.filter((a) => a.isEarned).length
    return Response.json({
      achievements: achievements.map((a) => ({ ...a, criteria: { type: 'milestone', value: a.target } })),
      newlyEarned,
      stats: { earned, total: achievements.length, percentage: Math.round((earned / achievements.length) * 100) },
    })
  } catch (error) {
    console.error('Achievements fetch error:', error)
    return Response.json({ error: 'Failed to fetch achievements' }, { status: 500 })
  }
}
