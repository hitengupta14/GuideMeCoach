import { db } from '@/db'
import { workoutSessions } from '@/db/schema'
import { and, eq, gte, lt } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { verifySession } from '@/lib/auth-helpers'
import { isCompletedSession } from '@/lib/workout-sessions'
import { dayKey, zonedTime } from '@/lib/metrics/training'
import { userToday } from '@/lib/metrics/user-time'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const userId = await verifySession(req)
    if (!userId) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }
    // Months and days are the person's own (WRK-05). The month used to end at 00:00 on its last
    // day, so workouts on that day were missing.
    const { tz, today } = await userToday(userId)
    const params = new URL(req.url).searchParams
    const [ty, tm] = today.split('-').map(Number)
    const yearNum = Number.parseInt(params.get('year') ?? '', 10) || ty
    const monthParam = Number.parseInt(params.get('month') ?? '', 10)
    const monthNum = Number.isInteger(monthParam) && monthParam >= 0 && monthParam <= 11 ? monthParam : tm - 1
    const month = String(monthNum)
    const year = String(yearNum)
    const firstKey = `${yearNum}-${String(monthNum + 1).padStart(2, '0')}-01`
    const nextKey = monthNum === 11 ? `${yearNum + 1}-01-01` : `${yearNum}-${String(monthNum + 2).padStart(2, '0')}-01`
    const firstDay = new Date(`${firstKey}T00:00:00Z`)
    const lastDay = new Date(new Date(`${nextKey}T00:00:00Z`).getTime() - 86_400_000)

    const sessions = await db
      .select({
        id: workoutSessions.id,
        dayName: workoutSessions.dayName,
        duration: workoutSessions.duration,
        difficulty: workoutSessions.difficulty,
        completedAt: workoutSessions.completedAt,
        energyLevel: workoutSessions.energyLevel,
      })
      .from(workoutSessions)
      .where(
        and(
          eq(workoutSessions.userId, userId),
          isCompletedSession,
          gte(workoutSessions.completedAt, zonedTime(firstKey, 0, tz)),
          lt(workoutSessions.completedAt, zonedTime(nextKey, 0, tz))
        )
      )

    const calendarData: Record<string, any[]> = {}
    sessions.forEach((session) => {
      const date = dayKey(session.completedAt!, tz)
      if (!calendarData[date]) calendarData[date] = []
      calendarData[date].push(session)
    })

    // Generate calendar grid (Sunday = 0, Saturday = 6)
    const daysInMonth = lastDay.getUTCDate()
    const firstDayOfWeek = firstDay.getUTCDay()
    
    const calendarGrid: (number | null)[] = []
    
    // Add empty days before month starts
    for (let i = 0; i < firstDayOfWeek; i++) {
      calendarGrid.push(null)
    }

    // Add days of the month
    for (let day = 1; day <= daysInMonth; day++) {
      calendarGrid.push(day)
    }

    // Convert to weeks
    const weeks: (number | null)[][] = []
    for (let i = 0; i < calendarGrid.length; i += 7) {
      weeks.push(calendarGrid.slice(i, i + 7))
    }

    // Add workout data to calendar
    const calendarWithWorkouts = weeks.map(week =>
      week.map(day => {
        if (day === null) return null

        const dateStr = `${firstKey.slice(0, 8)}${String(day).padStart(2, '0')}`

        return {
          day,
          workouts: calendarData[dateStr] || [],
          hasWorkout: !!calendarData[dateStr],
        }
      })
    )

    return Response.json({
      month: parseInt(month as string),
      year: parseInt(year as string),
      weeks: calendarWithWorkouts,
      totalWorkouts: sessions.length,
      sessionsByDate: calendarData,
    })
  } catch (error) {
    console.error('Calendar fetch error:', error)
    return Response.json(
      { error: 'Failed to fetch calendar data' },
      { status: 500 }
    )
  }
}
