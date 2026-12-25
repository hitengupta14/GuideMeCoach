import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { workoutSessions } from '@/db/schema'
import { and, eq } from 'drizzle-orm'
import { awardAchievements } from '@/lib/achievements/service'
import { verifySession } from '@/lib/auth-helpers'

// Get a workout session by id (must belong to the authenticated user)
export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const userId = await verifySession(request)
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id } = params
    if (!id) {
      return NextResponse.json({ error: 'Session id is required' }, { status: 400 })
    }

    const session = await db
      .select()
      .from(workoutSessions)
      .where(and(eq(workoutSessions.id, id), eq(workoutSessions.userId, userId)))
      .limit(1)
      .then((rows) => rows[0])

    if (!session) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 })
    }

    return NextResponse.json(session)
  } catch (error) {
    console.error('Error fetching session:', error)
    return NextResponse.json({ error: 'Failed to fetch session' }, { status: 500 })
  }
}

// Finish a workout session (WRK-02): this is the moment it starts to count.
// Body: { duration?, completedAt? } finishes it. { status: 'abandoned' } discards it instead.
export async function PUT(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const userId = await verifySession(request)
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id } = params
    const body = await request.json().catch(() => ({}))
    const { duration, completedAt, status } = body as { duration?: unknown; completedAt?: unknown; status?: unknown }

    if (!id) {
      return NextResponse.json({ error: 'Session id is required' }, { status: 400 })
    }
    if (status !== undefined && status !== 'completed' && status !== 'abandoned') {
      return NextResponse.json({ error: 'status must be completed or abandoned' }, { status: 400 })
    }
    if (duration !== undefined && duration !== null && (typeof duration !== 'number' || !Number.isFinite(duration) || duration < 0 || duration > 24 * 60)) {
      return NextResponse.json({ error: 'duration must be minutes between 0 and 1440' }, { status: 400 })
    }
    let finishedAt = new Date()
    if (completedAt) {
      finishedAt = new Date(completedAt as string)
      // Offline finishes arrive later with their real time; reject nonsense and the future.
      if (Number.isNaN(finishedAt.getTime()) || finishedAt.getTime() > Date.now() + 5 * 60_000) {
        return NextResponse.json({ error: 'completedAt is not a valid time' }, { status: 400 })
      }
    }

    const updated = await db
      .update(workoutSessions)
      .set(
        status === 'abandoned'
          ? { status: 'abandoned', completedAt: null }
          : {
              status: 'completed',
              duration: typeof duration === 'number' ? Math.round(duration) : undefined,
              completedAt: finishedAt,
            }
      )
      .where(and(eq(workoutSessions.id, id), eq(workoutSessions.userId, userId)))
      .returning()

    if (updated.length === 0) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 })
    }

    // A finished workout can earn badges (WRK-04). Badges never block saving the workout.
    let newAchievements: Array<{ slug: string; name: string }> = []
    if (updated[0].status === 'completed') {
      newAchievements = await awardAchievements(userId)
        .then((r) => r.newlyEarned.map((a) => ({ slug: a.slug, name: a.name })))
        .catch((error) => {
          console.error('Awarding achievements failed', error)
          return []
        })
    }
    return NextResponse.json({ ...updated[0], newAchievements })
  } catch (error) {
    console.error('Error updating session:', error)
    return NextResponse.json({ error: 'Failed to update session' }, { status: 500 })
  }
}
