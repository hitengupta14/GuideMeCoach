import { db } from '@/db'
import { workoutSessions } from '@/db/schema'
import { and, eq, gte } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { verifySession } from '@/lib/auth-helpers'
import { isCompletedSession } from '@/lib/workout-sessions'
import { currentDayStreak, longestDayStreak, trainingDays, weeklyCounts } from '@/lib/metrics/training'
import { userToday } from '@/lib/metrics/user-time'

export const dynamic = 'force-dynamic'

/** GET /api/analytics/streak: day streaks and workouts per week, in the person's own days (WRK-05/06). */
export async function GET(req: NextRequest) {
  try {
    const userId = await verifySession(req)
    if (!userId) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { tz, today } = await userToday(userId)
    // 365 days back, so a streak that started more than 90 days ago is counted in full.
    const since = new Date(Date.now() - 366 * 86_400_000)
    const sessions = await db
      .select({ completedAt: workoutSessions.completedAt })
      .from(workoutSessions)
      .where(and(eq(workoutSessions.userId, userId), isCompletedSession, gte(workoutSessions.completedAt, since)))
    const completed = sessions.map((s) => s.completedAt!)

    const ninetyDaysAgo = Date.now() - 90 * 86_400_000
    const recent = completed.filter((d) => d.getTime() >= ninetyDaysAgo)
    const days = trainingDays(completed, tz)

    return Response.json({
      currentStreak: currentDayStreak(days, today),
      maxStreak: longestDayStreak(trainingDays(recent, tz)),
      totalWorkouts: recent.length,
      weeklyData: weeklyCounts(completed, today, 12, tz).map((w, i) => ({ week: i + 1, workouts: w.workouts, date: w.weekStart })),
      allDates: Array.from(trainingDays(recent, tz)).sort(),
      timezone: tz,
    })
  } catch (error) {
    console.error('Streak calculation error:', error)
    return Response.json({ error: 'Failed to calculate streak' }, { status: 500 })
  }
}
