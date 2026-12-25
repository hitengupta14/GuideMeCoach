import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { notificationPreferences, workoutPlans, workoutSessions } from '@/db/schema'
import { currentDayStreak, daysBetween, dayKey, nextLocalHour, trainingDays } from '@/lib/metrics/training'
import { userToday } from '@/lib/metrics/user-time'
import { verifySession } from '@/lib/auth-helpers'
import { and, desc, eq, gte, sql } from 'drizzle-orm'
import type { WeeklyPlan, WorkoutDay } from '@/lib/planner/types'
import { isCompletedSession } from '@/lib/workout-sessions'

export const dynamic = 'force-dynamic'

function normalizePlanData(input: unknown): WeeklyPlan | null {
  if (!input || typeof input !== 'object') return null
  const maybe = input as any

  // Canonical: { weeks: [{ weekNumber, days: [...] }] }
  if (Array.isArray(maybe.weeks) && maybe.weeks[0]?.weekNumber !== undefined) {
    return maybe as WeeklyPlan
  }

  // Legacy: { weeks: [{ week, days: [...] }] }
  if (Array.isArray(maybe.weeks) && maybe.weeks[0]?.week !== undefined) {
    return {
      weeks: maybe.weeks.map((w: any) => ({
        weekNumber: w.week,
        days: Array.isArray(w.days)
          ? w.days.map((d: any, idx: number) => ({
              dayNumber: idx + 1,
              dayName: d.day || `Day ${idx + 1}`,
              focusMuscles: d.focusMuscle ? [d.focusMuscle] : [],
              exercises: Array.isArray(d.exercises)
                ? d.exercises.map((ex: any) => ({
                    exerciseId: ex.exerciseId,
                    exerciseName: ex.exerciseName,
                    sets: ex.sets,
                    reps: ex.reps,
                    restSeconds: 90,
                  }))
                : [],
            }))
          : [],
      })),
    }
  }

  return null
}

function flattenDays(plan: WeeklyPlan): Array<{ weekNumber: number; day: WorkoutDay }> {
  return plan.weeks
    .slice()
    .sort((a, b) => a.weekNumber - b.weekNumber)
    .flatMap((w) =>
      w.days
        .slice()
        .sort((a, b) => a.dayNumber - b.dayNumber)
        .map((day) => ({ weekNumber: w.weekNumber, day }))
    )
}

// POST - Set reminder preferences (DB-backed via notification_preferences)
export async function POST(request: NextRequest) {
  try {
    const userId = await verifySession(request)
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json().catch(() => ({} as any))
    const rawPrefs = body?.reminderPreferences && typeof body.reminderPreferences === 'object'
      ? body.reminderPreferences
      : body

    const {
      pushEnabled,
      dailyWorkoutReminder,
      missedWorkoutNudges,
      streakReinforcement,
      renewalReminders,
    } = rawPrefs as Partial<{
      pushEnabled: boolean
      dailyWorkoutReminder: boolean
      missedWorkoutNudges: boolean
      streakReinforcement: boolean
      renewalReminders: boolean
    }>

    const updates: Record<string, unknown> = { updatedAt: new Date() }
    if (typeof pushEnabled === 'boolean') updates.pushEnabled = pushEnabled
    if (typeof dailyWorkoutReminder === 'boolean') updates.dailyWorkoutReminder = dailyWorkoutReminder
    if (typeof missedWorkoutNudges === 'boolean') updates.missedWorkoutNudges = missedWorkoutNudges
    if (typeof streakReinforcement === 'boolean') updates.streakReinforcement = streakReinforcement
    if (typeof renewalReminders === 'boolean') updates.renewalReminders = renewalReminders
    // Local hour (0-23) for the daily reminder, in the person's own time zone (WRK-05).
    const reminderHour = (rawPrefs as { reminderHour?: unknown }).reminderHour
    if (reminderHour !== undefined) {
      if (!Number.isInteger(reminderHour) || (reminderHour as number) < 0 || (reminderHour as number) > 23) {
        return NextResponse.json({ error: 'reminderHour must be a whole hour from 0 to 23' }, { status: 400 })
      }
      updates.reminderHour = reminderHour
    }

    if (Object.keys(updates).length === 1) {
      return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 })
    }

    const [saved] = await db
      .insert(notificationPreferences)
      .values({ userId, ...(updates as any) })
      .onConflictDoUpdate({
        target: notificationPreferences.userId,
        set: updates as any,
      })
      .returning()

    return NextResponse.json({
      success: true,
      message: 'Reminder preferences saved',
      preferences: saved,
    })
  } catch (error) {
    console.error('Reminder preferences error:', error)
    return NextResponse.json(
      { error: 'Failed to save reminder preferences' },
      { status: 500 }
    )
  }
}

// GET - Get next workout + personalized reminders (DB-backed)
export async function GET(request: NextRequest) {
  try {
    const userId = await verifySession(request)
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Ensure prefs exist with defaults
    await db.insert(notificationPreferences).values({ userId }).onConflictDoNothing()
    const prefs = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .then((rows) => rows[0])
    const { tz, today } = await userToday(userId)

    const activePlan = await db.query.workoutPlans.findFirst({
      where: and(eq(workoutPlans.userId, userId), eq(workoutPlans.isActive, true)),
    })

    let nextWorkout: any = null
    const reminders: any[] = []

    if (activePlan?.planData) {
      const planData = normalizePlanData(activePlan.planData)
      const days = planData ? flattenDays(planData) : []

      if (days.length > 0) {
        const completedCount = await db
          .select({ count: sql<number>`count(*)` })
          .from(workoutSessions)
          .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.planId, activePlan.id), isCompletedSession))
          .then((rows) => Number(rows[0]?.count || 0))

        const dayIndex = completedCount % days.length
        const next = days[dayIndex]

        nextWorkout = {
          planId: activePlan.id,
          planName: activePlan.name,
          weekNumber: next.weekNumber,
          dayNumber: next.day.dayNumber,
          dayName: next.day.dayName,
          focusMuscles: next.day.focusMuscles,
          exercises: next.day.exercises,
          dayIndex,
          totalDays: days.length,
          completedSessionsForPlan: completedCount,
        }

        reminders.push({
          id: `next_workout:${activePlan.id}:${next.weekNumber}:${next.day.dayNumber}`,
          type: 'scheduled_workout',
          title: next.day.dayName || 'Next workout',
          description: `Next session from your active plan: ${activePlan.name}`,
          scheduledFor: nextLocalHour(new Date(), prefs?.reminderHour ?? 18, tz).toISOString(),
          priority: 'high',
          reminderTime: 1800,
        })
      }
    }

    const recent = await db
      .select({ completedAt: workoutSessions.completedAt })
      .from(workoutSessions)
      .where(and(eq(workoutSessions.userId, userId), isCompletedSession, gte(workoutSessions.completedAt, new Date(Date.now() - 366 * 86_400_000))))
      .orderBy(desc(workoutSessions.completedAt))

    // The shared streak and days-since rules, in the person's own days (WRK-05, WRK-06).
    const streak = currentDayStreak(trainingDays(recent.map((r) => r.completedAt!), tz), today)
    const daysSinceWorkout = recent[0]?.completedAt ? daysBetween(dayKey(recent[0].completedAt, tz), today) : null

    if (prefs?.streakReinforcement !== false && streak >= 3) {
      reminders.push({
        id: `streak:${streak}`,
        type: 'motivation',
        title: streak >= 7 ? ` ${streak}-day streak!` : 'Keep your streak going',
        description: `You have a ${streak}-day workout streak. Great work — keep it up!`,
        scheduledFor: new Date().toISOString(),
        priority: 'medium',
        reminderTime: 0,
      })
    }

    if (prefs?.missedWorkoutNudges !== false && typeof daysSinceWorkout === 'number' && daysSinceWorkout >= 3) {
      reminders.push({
        id: `missed:${daysSinceWorkout}`,
        type: 'motivation',
        title: 'Quick reset today',
        description: `It’s been ${daysSinceWorkout} days since your last workout. Even 15 minutes counts.`,
        scheduledFor: new Date().toISOString(),
        priority: 'medium',
        reminderTime: 0,
      })
    }

    return NextResponse.json({
      reminders,
      nextWorkout,
      preferences: prefs,
    })
  } catch (error) {
    console.error('Reminders fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch reminders' }, { status: 500 })
  }
}
