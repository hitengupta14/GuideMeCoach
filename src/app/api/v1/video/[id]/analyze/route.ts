import { NextRequest, NextResponse } from 'next/server'
import { verifySession } from '@/lib/auth-helpers'

/**
 * Video form analysis does not exist yet. This route used to return a fixed score of 7.5
 * without looking at the video, so it now says the feature is unavailable.
 */
export async function POST(req: NextRequest) {
  const userId = await verifySession(req)
  if (!userId) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }
  return NextResponse.json(
    {
      success: false,
      error: 'Video form analysis is not available yet. Your video was not scored.',
      code: 'FEATURE_UNAVAILABLE',
    },
    { status: 503 }
  )
}
