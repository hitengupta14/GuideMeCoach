import { NextRequest, NextResponse } from 'next/server'
import { verifySession } from '@/lib/auth-helpers'
import { db } from '@/db'
import { users, workoutPlans, workoutSessions, workoutLogs } from '@/db/schema'
import { eq, and, desc, gte, inArray, sql } from 'drizzle-orm'
import { logger } from '@/lib/logger'
import { getAdaptiveWorkoutRecommendations, getOpenAIModel, isOpenAIConfigured } from '@/lib/ai'
import { aiRateLimiter } from '@/lib/rate-limit'
import { checkQuota, logAIUsage, releaseQuota, reserveQuota } from '@/lib/ai-quota'
import { getPremiumStatus } from '@/lib/entitlements'
import { withApiTelemetry } from '@/lib/api-telemetry'
import { hashAIRequest, getCachedAIResponse, cacheAIResponse } from '@/lib/ai-cache'
import { plannedDaysPerWeek } from '@/lib/planner/adaptive'

function difficultyToNumber(difficulty: string | null): number {
  if (!difficulty) return 5
  const d = difficulty.toLowerCase()
  if (d === 'easy') return 3
  if (d === 'hard') return 8
  return 5
}

function clamp(num: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, num))
}

async function getAdaptiveRecommendations(request: NextRequest) {
  try {
    const userId = await verifySession(request)
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const premium = await getPremiumStatus(userId)

    // Get user profile with premium and health data
    const [user] = await db
      .select({
        goals: users.goals,
        experienceLevel: users.experienceLevel,
        timeAvailability: users.timeAvailability,
        medicalConditions: users.medicalConditions,
        painAreas: users.painAreas,
        availableEquipment: users.availableEquipment,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    // Get recent workouts (last 30 days)
    const thirtyDaysAgo = new Date()
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)

    const recentWorkouts = await db
      .select()
      .from(workoutSessions)
      .where(and(eq(workoutSessions.userId, userId), gte(workoutSessions.completedAt, thirtyDaysAgo)))
      .orderBy(desc(workoutSessions.completedAt))
      .limit(20)

    const sessionIds = recentWorkouts.map((s) => s.id)

    // Aggregate per-session metrics dynamically from logs
    const perSessionAgg = sessionIds.length
      ? await db
          .select({
            sessionId: workoutLogs.sessionId,
            exerciseCount: sql<number>`count(*)`,
            avgRpe: sql<number>`avg(${workoutLogs.rpe})`,
          })
          .from(workoutLogs)
          .where(inArray(workoutLogs.sessionId, sessionIds))
          .groupBy(workoutLogs.sessionId)
      : []

    const metricsMap = new Map<string, { exerciseCount: number; avgRpe: number }>()
    for (const m of perSessionAgg) {
      metricsMap.set(m.sessionId, {
        exerciseCount: Number(m.exerciseCount) || 0,
        avgRpe: Number(m.avgRpe) || 0,
      })
    }

    // Compute recovery dynamically (1-10) based on last 7 days
    const sevenDaysAgo = new Date()
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)

    // The query only returns finished sessions (it filters on completed_at), so the time is set.
    const lastWeekSessions = recentWorkouts.filter((w) => w.completedAt! >= sevenDaysAgo)
    const workoutsThisWeek = lastWeekSessions.length
    const restDaysInWeek = 7 - Math.min(workoutsThisWeek, 7)
    const energyLevels = lastWeekSessions.map((s) => (typeof s.energyLevel === 'number' ? s.energyLevel || 0 : 0)).filter((n) => n > 0)
    const avgEnergy = energyLevels.length ? energyLevels.reduce((a, b) => a + b, 0) / energyLevels.length : 5

    const rpeValues = lastWeekSessions
      .map((s) => metricsMap.get(s.id)?.avgRpe || 0)
      .filter((n) => n > 0)
    const avgRpe = rpeValues.length ? rpeValues.reduce((a, b) => a + b, 0) / rpeValues.length : 5
    // Without logged RPE the 5 above is a placeholder, not a measurement: no intensity advice from it.
    const measuredRpe = rpeValues.length ? avgRpe : null

    let recovery10 = 7
    if (avgRpe >= 8.5) recovery10 -= 2
    else if (avgRpe >= 7.5) recovery10 -= 1

    if (avgEnergy >= 7.5) recovery10 += 1
    else if (avgEnergy <= 4.5) recovery10 -= 1

    if (restDaysInWeek === 0) recovery10 -= 3
    else if (restDaysInWeek === 1) recovery10 -= 1
    else if (restDaysInWeek >= 2) recovery10 += 1

    recovery10 = clamp(Math.round(recovery10 * 10) / 10, 1, 10)

    const workoutData = recentWorkouts.map((w) => {
      const metrics = metricsMap.get(w.id)
      return {
        date: w.completedAt!.toISOString().split('T')[0],
        exercises: metrics?.exerciseCount || 0,
        difficulty: difficultyToNumber((w.difficulty as unknown) as string | null),
        energyLevel: w.energyLevel || 5,
        rpe: metrics?.avgRpe || 5,
        completedSuccessfully: (metrics?.exerciseCount || 0) > 0,
      }
    })

    const stats = {
      totalWorkouts: recentWorkouts.length,
      averageRecovery: recovery10,
      currentStreak: calculateStreak(recentWorkouts),
      lastWorkout: recentWorkouts[0]?.completedAt || null,
    }
    const userIsPremium = premium.isPremium

    // Too little history to adjust anything: say so instead of advising from defaults, and
    // spend no AI quota on it.
    if (recentWorkouts.length < MIN_WORKOUTS_FOR_ADVICE) {
      return NextResponse.json({
        recommendations: null,
        needsMoreWorkouts: true,
        minimumWorkouts: MIN_WORKOUTS_FOR_ADVICE,
        isPremium: userIsPremium,
        type: 'none',
        stats,
      })
    }

    // Get adaptive recommendations with timeout
    let recommendations
    let type: 'ai' | 'formula' = 'formula'
    let quotaInfo: any = null
    
    let reserved: (() => Promise<unknown>) | null = null
    try {
      // Premium users get AI-powered recommendations with medical conditions
      if (userIsPremium && isOpenAIConfigured()) {
        const goal = (user.goals?.[0] as string) || 'muscle_gain'
        // The person's own schedule: days a week in their active plan (null without one).
        const activePlan = await db.query.workoutPlans.findFirst({
          where: and(eq(workoutPlans.userId, userId), eq(workoutPlans.isActive, true)),
          columns: { planData: true },
        })
        const planDays = activePlan ? plannedDaysPerWeek(activePlan.planData) : null

        const cacheKey = hashAIRequest('insights.adaptive', {
          v: 2, // 2: planDays from the active plan
          userId,
          goal,
          experienceLevel: user.experienceLevel || 'intermediate',
          planDays,
          workoutsThisWeek,
          recovery10,
          avgRpe: Number(avgRpe.toFixed(2)),
          lastWorkoutAt: recentWorkouts[0]?.completedAt ? new Date(recentWorkouts[0].completedAt).toISOString() : null,
          medicalConditions: (user.medicalConditions || []).map((c) => String(c)).sort(),
          painAreas: (user.painAreas || []).map((p) => String(p)).sort(),
          equipment: (user.availableEquipment || []).map((e) => String(e)).sort(),
        })

        const cached = await getCachedAIResponse(cacheKey, 6) // 6 hours
        if (cached) {
          recommendations = cached
          type = 'ai'
          quotaInfo = await checkQuota(userId, 'insights', userIsPremium)
        } else {
          const rl = await aiRateLimiter(request)
          if (!rl.allowed) {
            return NextResponse.json(
              { error: 'Too many AI requests. Please try again later.' },
              { status: 429, headers: { 'Retry-After': rl.retryAfter?.toString() || '3600' } }
            )
          }

          const reservation = await reserveQuota(userId, 'insights', userIsPremium)
          const quota = { ...reservation.quota, allowed: reservation.allowed }
          if (reservation.allowed) reserved = () => releaseQuota(userId, 'insights')
          quotaInfo = quota
          if (!quota.allowed) {
            // Fall back to formula-based recommendations when AI quota is exhausted.
            recommendations = generateSimpleRecommendations(recovery10, measuredRpe, workoutsThisWeek)
            type = 'formula'
          } else {
            const startTime = Date.now()

            recommendations = await getAdaptiveWorkoutRecommendations({
              recentWorkouts: workoutData,
              averageRecovery: recovery10,
              currentStreak: calculateStreak(recentWorkouts),
              goal,
              experienceLevel: user.experienceLevel || 'intermediate',
              workoutPlanDays: planDays,
              // Premium: Include health data for personalized recommendations
              medicalConditions: user.medicalConditions || [],
              painAreas: user.painAreas || [],
              availableEquipment: user.availableEquipment || [],
            })

            type = 'ai'

            await logAIUsage({
              userId,
              feature: 'insights',
              model: getOpenAIModel(),
              responseTime: Date.now() - startTime,
              success: true,
            })

            await cacheAIResponse(cacheKey, 'insights.adaptive', recommendations, {
              userId,
              goal,
              lastWorkoutAt: recentWorkouts[0]?.completedAt || null,
            })
          }
        }
      } else {
        // Free users get simple formula-based recommendations
        recommendations = generateSimpleRecommendations(recovery10, measuredRpe, workoutsThisWeek)
      }
    } catch (aiError) {
      if (reserved) {
        // The credit is refunded and the failure recorded; the formula result below is labelled as such.
        await reserved().catch(() => {})
        await logAIUsage({
          userId,
          feature: 'insights',
          model: getOpenAIModel(),
          success: false,
          errorMessage: (aiError as Error).message,
        }).catch(() => {})
        if (quotaInfo) quotaInfo = { ...quotaInfo, used: Math.max(0, quotaInfo.used - 1), remaining: quotaInfo.remaining + 1 }
      }
      logger.error('AI adaptive recommendations failed', aiError as Error)
      // Fallback to simple recommendations for premium users if AI fails
      recommendations = generateSimpleRecommendations(recovery10, measuredRpe, workoutsThisWeek)
      type = 'formula'
    }

    logger.info('Adaptive workout recommendations generated', {
      userId,
      shouldDeload: recommendations.shouldDeload,
      type,
      isPremium: userIsPremium,
    })

    return NextResponse.json({
      recommendations,
      isPremium: userIsPremium,
      type,
      quota: quotaInfo
        ? {
            used: quotaInfo.used,
            remaining: quotaInfo.remaining,
            limit: quotaInfo.limit,
            resetAt: quotaInfo.resetAt,
          }
        : undefined,
      stats,
    })
  } catch (error) {
    logger.error('Adaptive recommendations error', error as Error)
    return NextResponse.json({ error: 'Failed to fetch recommendations' }, { status: 500 })
  }
}

/** Fewer finished workouts than this in 30 days is not enough to adjust a programme from. */
const MIN_WORKOUTS_FOR_ADVICE = 3

export const GET = withApiTelemetry(getAdaptiveRecommendations, { name: 'workouts.adaptive-recommendations' })

function calculateStreak(workouts: typeof workoutSessions.$inferSelect[]): number {
  if (workouts.length === 0) return 0

  let streak = 0
  let currentDate = new Date()
  currentDate.setHours(0, 0, 0, 0)

  for (const workout of workouts) {
    const workoutDate = new Date(workout.completedAt!)
    workoutDate.setHours(0, 0, 0, 0)

    const dayDiff = Math.floor((currentDate.getTime() - workoutDate.getTime()) / (1000 * 60 * 60 * 24))

    if (dayDiff === streak) {
      streak++
    } else {
      break
    }
  }

  return streak
}

// Formula-based simple recommendations for free users
function generateSimpleRecommendations(recovery: number, avgRpe: number | null, workoutsThisWeek: number) {
  let shouldDeload = false
  let volumeChange = 0
  let volumeRationale = 'Maintain current volume'
  let intensityRecommendation = 'Maintain current intensity'
  let recoveryFocus: string[] = []

  // Deload logic
  if (avgRpe !== null && recovery < 4 && avgRpe > 8) {
    shouldDeload = true
  }

  // Volume adjustment
  if (avgRpe !== null && avgRpe < 5 && recovery > 7) {
    volumeChange = 10
    volumeRationale = 'You can handle more volume - gradually increase'
  } else if ((avgRpe !== null && avgRpe > 8.5) || recovery < 4) {
    volumeChange = -15
    volumeRationale = 'Reduce volume to improve recovery'
  }

  // Intensity adjustment
  if (avgRpe === null) {
    intensityRecommendation = 'Keep your current intensity'
  } else if (avgRpe < 5.5) {
    // Gradual and with reps in reserve: the app cannot see form or fatigue.
    intensityRecommendation = 'Add a little weight or a rep or two, still leaving 1-2 reps in reserve'
  } else if (avgRpe > 8.5) {
    intensityRecommendation = 'Reduce intensity - leave 2-3 reps in reserve'
  }

  // Recovery focus
  if (recovery < 6) {
    recoveryFocus = ['Prioritize sleep (7-9 hours)', 'Increase protein intake', 'Add active recovery sessions']
  } else if (workoutsThisWeek >= 6) {
    recoveryFocus = ['Consider a rest day', 'Focus on mobility work']
  }

  return {
    shouldDeload,
    deloadRecommendation: shouldDeload ? 'Take a deload week: reduce volume by 40% while maintaining intensity' : null,
    volumeAdjustment: {
      current: 'Current volume',
      recommended: volumeChange > 0 ? 'Increase volume' : volumeChange < 0 ? 'Decrease volume' : 'Maintain volume',
      change: volumeChange,
      rationale: volumeRationale,
    },
    intensityAdjustment: {
      current: 'Current intensity',
      recommended: intensityRecommendation,
      rationale:
        avgRpe === null
          ? 'Log how hard each set felt (RPE) to get an intensity suggestion.'
          : 'Based on average RPE and recovery',
    },
    exerciseSwaps: [],
    recoveryFocus,
    motivationalTip: recovery > 7 ? 'Great recovery! Keep pushing forward.' : 'Focus on recovery this week.',
  }
}
