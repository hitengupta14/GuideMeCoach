import { NextRequest, NextResponse } from 'next/server'
import { buildStandardPlan, PlanBuildError } from '@/lib/planner/standard-plan'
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

    let plan
    try {
      plan = await buildStandardPlan(preferences, 12)
    } catch (error) {
      if (error instanceof PlanBuildError) {
        return NextResponse.json({ error: `${error.message} Try adding equipment, choosing "both" for location, or a longer session.` }, { status: 422 })
      }
      throw error
    }

    const totalExercises = plan.weeks.reduce(
      (sum, week) => sum + week.days.reduce((daySum, day) => daySum + day.exercises.length, 0),
      0
    )

    return NextResponse.json({
      success: true,
      plan,
      metadata: {
        totalExercises,
        durationWeeks: 12,
        experienceLevel: preferences.experienceLevel,
        goals: preferences.goals,
        medicalConditions: preferences.medicalConditions,
        daysPerWeek: plan.weeks[0]?.days.length ?? 0,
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
