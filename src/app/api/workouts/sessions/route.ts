import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { workoutSessions } from '@/db/schema'
import { and, desc, eq, gte, isNull } from 'drizzle-orm'
import { verifySession } from '@/lib/auth-helpers'
import { RESUME_WITHIN_MS } from '@/lib/workout-sessions'
import { MAX_PAGE_SIZE, afterCursor, decodeCursor, encodeCursor, pageOf, pageSize } from '@/lib/pagination'

// Start a workout session, or carry on the unfinished one for the same plan day
export async function POST(request: NextRequest) {
  try {
    const authUserId = await verifySession(request)
    if (!authUserId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { id, dayName, planId } = body as { id?: string; dayName?: string; planId?: string }

    if (!dayName) {
      return NextResponse.json(
        { error: 'dayName is required' },
        { status: 400 }
      )
    }

    const providedId = typeof id === 'string' && id.length > 0 ? id : undefined
    if (providedId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(providedId)) {
      return NextResponse.json({ error: 'Invalid session id' }, { status: 400 })
    }

    // Opening the same plan day again soon after carries on the unfinished workout instead of
    // starting a second one; its saved sets come back in the logger. An explicit id (offline
    // start) is always honoured.
    if (!providedId) {
      const since = new Date(Date.now() - RESUME_WITHIN_MS)
      const [open] = await db
        .select()
        .from(workoutSessions)
        .where(
          and(
            eq(workoutSessions.userId, authUserId),
            eq(workoutSessions.status, 'in_progress'),
            eq(workoutSessions.dayName, dayName),
            planId ? eq(workoutSessions.planId, planId) : isNull(workoutSessions.planId),
            gte(workoutSessions.startedAt, since)
          )
        )
        .orderBy(desc(workoutSessions.startedAt))
        .limit(1)
      if (open) return NextResponse.json({ ...open, resumed: true }, { status: 200 })
    }

    const inserted = await db
      .insert(workoutSessions)
      .values({
        id: providedId,
        userId: authUserId,
        dayName,
        planId: planId || undefined,
        duration: 0, // set when the session is finished
        status: 'in_progress', // counts only once finished (WRK-02)
        startedAt: new Date(),
        completedAt: null,
      })
      .onConflictDoNothing({ target: workoutSessions.id })
      .returning()

    const session =
      inserted[0] ||
      (providedId
        ? await db
            .select()
            .from(workoutSessions)
            .where(and(eq(workoutSessions.id, providedId), eq(workoutSessions.userId, authUserId)))
            .limit(1)
            .then((rows) => rows[0])
        : null)

    if (!session) {
      return NextResponse.json({ error: 'Failed to create session' }, { status: 500 })
    }

    return NextResponse.json(session, { status: 201 })
  } catch (error) {
    console.error('Error creating workout session:', error)
    return NextResponse.json({ error: 'Failed to create session' }, { status: 500 })
  }
}

// Get user's workout sessions
export async function GET(request: NextRequest) {
  try {
    const authUserId = await verifySession(request)
    if (!authUserId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Newest first, at most 50 a page (PERF-02). Without ?paged=1 the reply is the plain array
    // older clients expect (the newest page); with it, { items, hasMore, nextCursor }.
    const params = request.nextUrl.searchParams
    const size = pageSize(params, MAX_PAGE_SIZE)
    const cursor = decodeCursor(params.get('cursor'))
    if (cursor === null) return NextResponse.json({ error: 'Invalid cursor' }, { status: 400 })

    const rows = await db
      .select()
      .from(workoutSessions)
      .where(
        and(
          eq(workoutSessions.userId, authUserId),
          cursor ? afterCursor(workoutSessions.createdAt, workoutSessions.id, cursor) : undefined
        )
      )
      .orderBy(desc(workoutSessions.createdAt), desc(workoutSessions.id))
      .limit(size + 1)

    const page = pageOf(rows, size, (row) => encodeCursor(row.createdAt, row.id))
    if (params.get('paged') !== '1') return NextResponse.json(page.items)
    return NextResponse.json(page)
  } catch (error) {
    console.error('Error fetching sessions:', error)
    return NextResponse.json({ error: 'Failed to fetch sessions' }, { status: 500 })
  }
}
