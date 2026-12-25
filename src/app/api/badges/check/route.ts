import { NextRequest, NextResponse } from 'next/server'
import { verifySession } from '@/lib/auth-helpers'
import { awardAchievements } from '@/lib/achievements/service'
import { ACHIEVEMENT_RULES } from '@/lib/achievements/rules'

/**
 * The older badges endpoint, kept for the phone app and older screens. It now uses the same rule
 * set as /api/engagement/achievements (WRK-04).
 *
 * GET              the list of achievements
 * GET ?userId=me   the list, with whether the signed-in person has earned each one
 * POST             awards whatever the signed-in person now meets
 */
export async function GET(request: NextRequest) {
  try {
    const userId = request.nextUrl.searchParams.get('userId')
    if (!userId) {
      return NextResponse.json(
        ACHIEVEMENT_RULES.map((r) => ({ slug: r.slug, name: r.name, description: r.description, icon: r.icon, criteria: { type: 'milestone', value: r.target } }))
      )
    }
    const authUserId = await verifySession(request)
    if (!authUserId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (authUserId !== userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { achievements } = await awardAchievements(authUserId)
    return NextResponse.json(
      achievements.map((a) => ({ ...a, criteria: { type: 'milestone', value: a.target }, earned: a.isEarned, earnedAt: a.earnedAt ?? undefined }))
    )
  } catch (error) {
    console.error('Error fetching badges:', error)
    return NextResponse.json({ error: 'Failed to fetch badges' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = await verifySession(request)
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const { newlyEarned } = await awardAchievements(userId)
    return NextResponse.json({
      newBadges: newlyEarned.map((a) => ({ userId, badgeId: a.id, slug: a.slug, name: a.name, earnedAt: a.earnedAt })),
      message: newlyEarned.length > 0 ? `You earned ${newlyEarned.length} new badge${newlyEarned.length === 1 ? '' : 's'}!` : 'Keep working towards badges!',
    })
  } catch (error) {
    console.error('Error awarding badges:', error)
    return NextResponse.json({ error: 'Failed to award badges' }, { status: 500 })
  }
}
