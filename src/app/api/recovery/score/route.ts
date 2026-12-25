import { db } from '@/db'
import { painEntries, sorenessEntries, workoutLogs, workoutSessions } from '@/db/schema'
import { and, eq, gte, inArray, isNotNull } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { verifySession } from '@/lib/auth-helpers'
import { wearableData } from '@/db/schema-mobile'
import { isCompletedSession } from '@/lib/workout-sessions'
import { assessRecovery } from '@/lib/recovery/assess'

export const dynamic = 'force-dynamic'

const DAY = 86_400_000

async function averageSleepHours(userId: string, since: Date): Promise<number | null> {
  try {
    const rows = await db
      .select({ value: wearableData.value })
      .from(wearableData)
      .where(and(eq(wearableData.userId, userId), eq(wearableData.metricType, 'sleep_minutes'), gte(wearableData.recordedAt, since)))
    const minutes = rows.map((r) => Number(r.value)).filter((n) => Number.isFinite(n) && n >= 0)
    return minutes.length ? minutes.reduce((a, b) => a + b, 0) / minutes.length / 60 : null
  } catch {
    // Wearable data is optional; the result still stands without it.
    return null
  }
}

/** GET /api/recovery/score: recovery status from completed workouts, effort, pain, soreness and sleep (AI-09). */
export async function GET(req: NextRequest) {
  try {
    const userId = await verifySession(req)
    if (!userId) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const now = new Date()
    const weekAgo = new Date(now.getTime() - 7 * DAY)
    const twoWeeksAgo = new Date(now.getTime() - 14 * DAY)

    const sessions = await db
      .select({
        id: workoutSessions.id,
        completedAt: workoutSessions.completedAt,
        duration: workoutSessions.duration,
        energyLevel: workoutSessions.energyLevel,
        difficulty: workoutSessions.difficulty,
      })
      .from(workoutSessions)
      .where(and(eq(workoutSessions.userId, userId), isCompletedSession, gte(workoutSessions.completedAt, twoWeeksAgo)))

    const weekIds = sessions.filter((s) => s.completedAt! >= weekAgo).map((s) => s.id)
    const rpe = weekIds.length
      ? (
          await db
            .select({ rpe: workoutLogs.rpe })
            .from(workoutLogs)
            .where(and(inArray(workoutLogs.sessionId, weekIds), isNotNull(workoutLogs.rpe)))
        ).map((r) => Number(r.rpe))
      : []

    const pain = await db
      .select({ recordedAt: painEntries.recordedAt, joints: painEntries.joints, redFlags: painEntries.redFlags })
      .from(painEntries)
      .where(and(eq(painEntries.userId, userId), gte(painEntries.recordedAt, weekAgo)))
    const soreness = await db
      .select({ recordedAt: sorenessEntries.recordedAt, areas: sorenessEntries.areas })
      .from(sorenessEntries)
      .where(and(eq(sorenessEntries.userId, userId), gte(sorenessEntries.recordedAt, weekAgo)))

    const result = assessRecovery({
      now,
      sessions: sessions.map((s) => ({ completedAt: s.completedAt!, duration: s.duration, energyLevel: s.energyLevel, difficulty: s.difficulty })),
      rpe,
      pain: pain.map((p) => ({ recordedAt: p.recordedAt, joints: p.joints ?? {}, redFlags: p.redFlags ?? [] })),
      soreness: soreness.map((s) => ({ recordedAt: s.recordedAt, areas: s.areas ?? {} })),
      sleepHours: await averageSleepHours(userId, weekAgo),
    })

    return Response.json({ ...result, lastUpdated: now.toISOString() })
  } catch (error) {
    console.error('Recovery score error:', error)
    return Response.json({ error: 'Failed to calculate recovery score' }, { status: 500 })
  }
}
