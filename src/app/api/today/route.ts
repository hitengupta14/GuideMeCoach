import { NextRequest, NextResponse } from 'next/server'
import { verifySession } from '@/lib/auth-helpers'
import { todayFor } from '@/lib/today'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const userId = await verifySession(request)
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    return NextResponse.json(await todayFor(userId))
  } catch (error) {
    console.error('Today API error:', error)
    return NextResponse.json({ error: 'Failed to load today' }, { status: 500 })
  }
}
