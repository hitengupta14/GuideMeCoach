import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { exercises, exerciseMuscles, users, workoutPlans } from '@/db/schema'
import { eq, inArray, and } from 'drizzle-orm'
import { filterExercisesForUser } from '@/lib/planner/filters'
import { generateProgressivePlan } from '@/lib/planner/generator'
import { applyHardConstraints } from '@/lib/planner/constraints'
import { sanitizePlanExercises } from '@/lib/planner/whitelist'
import type { UserPreferences } from '@/lib/planner/types'
import { PLAN_RESTRICTED_CODE, PLAN_RESTRICTED_MESSAGE } from '@/lib/planner/safety'
import { isUserPlanRestricted } from '@/lib/planner/user-restriction'
import { verifySession } from '@/lib/auth-helpers'
import { aiRateLimiter } from '@/lib/rate-limit'

/**
 * POST /api/planner/generate
 * Generate a personalized workout plan based on user preferences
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

    // Validate required high-signal fields
    const missingFields: string[] = []
    
    if (!preferences.age) missingFields.push('age')
    if (!preferences.weight) missingFields.push('weight')
    if (!preferences.height) missingFields.push('height')
    if (!preferences.gender) missingFields.push('gender')
    if (!preferences.experienceLevel) missingFields.push('experience level')
    if (!preferences.goals || preferences.goals.length === 0) missingFields.push('fitness goals')
    if (!preferences.availableEquipment || preferences.availableEquipment.length === 0) missingFields.push('available equipment')
    if (!preferences.preferredLocation) missingFields.push('preferred workout location')
    if (!preferences.timeAvailability) missingFields.push('time availability per session')
    
    if (missingFields.length > 0) {
      return NextResponse.json(
        {
          error: 'Please provide all required information',
          missingFields,
          message: `We need your ${missingFields.join(', ')} to create an effective workout plan.`,
        },
        { status: 400 }
      )
    }

    // Fetch all approved exercises only (exclude drafts)
    const allExercises = await db.query.exercises.findMany({
      where: eq(exercises.reviewStatus, 'approved')
    })

    // Fetch exercise-muscle relationships with muscle group details
    const allExerciseMuscles = await db.query.exerciseMuscles.findMany()
    
    // Fetch all muscle groups to map relationships
    const muscleGroups = await db.query.muscleGroups.findMany()
    const muscleGroupMap = new Map(muscleGroups.map(mg => [mg.id, mg]))

    // Transform to match our types
    const transformedExercises = allExercises.map((ex) => ({
      ...ex,
      equipment: ex.equipment as string[],
      movementPattern: (ex.movementPattern || []) as string[],
      medicalFlags: ex.medicalFlags as { notRecommendedFor: string[]; safeFor: string[] },
      benefits: ex.benefits as any,
    })) as any[]

    const transformedExerciseMuscles = allExerciseMuscles.map((em) => {
      const muscleGroup = muscleGroupMap.get(em.muscleGroupId)
      return {
        exerciseId: em.exerciseId,
        muscleGroupId: em.muscleGroupId,
        role: em.role as 'primary' | 'secondary' | 'stabilizer',
        muscleName: muscleGroup?.displayName || muscleGroup?.name || '',
      }
    })

    // Filter exercises based on user preferences
    const { filtered: filteredExercises } = filterExercisesForUser(
      transformedExercises,
      preferences,
      transformedExerciseMuscles
    )

    if (filteredExercises.length === 0) {
      return NextResponse.json(
        { error: 'No suitable exercises found for your profile. Please adjust your preferences.' },
        { status: 400 }
      )
    }

    // Generate progressive 12-week plan
    let plan = generateProgressivePlan(
      filteredExercises,
      transformedExerciseMuscles,
      preferences,
      12
    )

    // Whitelist exercises and apply hard constraints
    plan = sanitizePlanExercises(plan, new Set(filteredExercises.map((ex) => ex.id)))
    plan = applyHardConstraints(plan, preferences)

    // Calculate plan metadata
    const totalExercises = plan.weeks.reduce(
      (sum, week) => sum + week.days.reduce((daySum, day) => daySum + day.exercises.length, 0),
      0
    )

    if (totalExercises === 0) {
      return NextResponse.json(
        { error: 'We could not build a plan from these choices. Please use the custom planner.' },
        { status: 422 }
      )
    }

    return NextResponse.json({
      success: true,
      plan,
      metadata: {
        totalExercises,
        durationWeeks: 12,
        experienceLevel: preferences.experienceLevel,
        goals: preferences.goals,
        medicalConditions: preferences.medicalConditions,
        exercisesFound: filteredExercises.length,
      },
    })
  } catch (error) {
    console.error('Error generating plan:', error)
    return NextResponse.json(
      { error: 'Failed to generate workout plan' },
      { status: 500 }
    )
  }
}
