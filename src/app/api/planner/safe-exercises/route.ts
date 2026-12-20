import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { exercises } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { filterExercisesForUser } from '@/lib/planner/filters'
import type { UserPreferences } from '@/lib/planner/types'
import { PLAN_RESTRICTED_CODE, PLAN_RESTRICTED_MESSAGE } from '@/lib/planner/safety'
import { isUserPlanRestricted } from '@/lib/planner/user-restriction'
import { verifySession } from '@/lib/auth-helpers'
import { aiRateLimiter } from '@/lib/rate-limit'

/**
 * POST /api/planner/safe-exercises
 * Get exercises filtered for medical conditions and preferences
 */
export async function POST(request: NextRequest) {
  try {
    const userId = await verifySession(request)
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const rateLimit = await aiRateLimiter(request)
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfter ?? 3600) } }
      )
    }

    const preferences: UserPreferences = await request.json()
    if (await isUserPlanRestricted(userId, preferences?.medicalConditions)) {
      return NextResponse.json(
        {
          error: PLAN_RESTRICTED_MESSAGE,
          message: PLAN_RESTRICTED_MESSAGE,
          code: PLAN_RESTRICTED_CODE,
        },
        { status: 422 }
      )
    }

    // Fetch all exercises
    const allExercises = await db.query.exercises.findMany({
      where: eq(exercises.reviewStatus, 'approved')
    })

    // Transform to match our types
    const transformedExercises = allExercises.map((ex) => ({
      ...ex,
      equipment: ex.equipment as string[],
      movementPattern: (ex.movementPattern || []) as string[],
      medicalFlags: ex.medicalFlags as { notRecommendedFor: string[]; safeFor: string[] },
      benefits: ex.benefits as any,
    })) as any[]

    // Filter exercises
    const { filtered, excludedCount } = filterExercisesForUser(transformedExercises, preferences)

    return NextResponse.json({
      success: true,
      exercises: filtered,
      safeExercisesCount: filtered.length,
      excludedExercisesCount: excludedCount,
      totalExercises: transformedExercises.length,
      preferences: {
        medicalConditions: preferences.medicalConditions,
        equipment: preferences.availableEquipment,
        location: preferences.preferredLocation,
        experienceLevel: preferences.experienceLevel,
      },
    })
  } catch (error) {
    console.error('Error filtering exercises:', error)
    return NextResponse.json(
      { error: 'Failed to filter exercises' },
      { status: 500 }
    )
  }
}
