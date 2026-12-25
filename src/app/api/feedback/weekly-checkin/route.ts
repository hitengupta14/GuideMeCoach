import { NextRequest, NextResponse } from 'next/server'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '@/db'
import { weeklyCheckins, workoutPlans } from '@/db/schema'
import { verifySession } from '@/lib/auth-helpers'
import { awardAchievements } from '@/lib/achievements/service'
import { dayKey, weekStartKey, zonedTime } from '@/lib/metrics/training'
import { getUserTimeZone } from '@/lib/metrics/user-time'
import {
  analyzeRecentPerformance,
  applyProposal,
  changesPlan,
  completedOnPlan,
  proposeAdjustment,
  type PerformanceSummary,
  type PlanChange,
  type Proposal,
} from '@/lib/planner/adaptive'

const checkinSchema = z.object({
  feltStrongerOrLighter: z.boolean(),
  planEasyToFollow: z.number().int().min(1).max(5),
  hadPainOrDiscomfort: z.boolean(),
})

type StoredAdjustments = NonNullable<typeof weeklyCheckins.$inferSelect.adjustments>

function storedPerformance(p: PerformanceSummary) {
  return {
    averageRPE: p.averageRPE,
    averageEnergy: p.averageEnergy,
    completionRate: p.completionRate,
    missedWorkouts: p.expectedSessions === null ? null : Math.max(0, p.expectedSessions - p.completedSessions),
    plannedPerWeek: p.plannedPerWeek,
    completedSessions: p.completedSessions,
    expectedSessions: p.expectedSessions,
    windowDays: p.windowDays,
  }
}

/** Plain-language summary of what accepting would do. */
function describe(proposal: Proposal, preview: { changes: PlanChange[]; workouts: number } | null, hasPlan: boolean): string {
  if (!changesPlan(proposal)) return proposal.reason
  if (!hasPlan) return `${proposal.reason} Start a plan to have suggestions like this applied for you.`
  if (!preview || preview.workouts === 0) return proposal.reason
  const what =
    proposal.volumeChange < 0 ? 'fewer sets' : proposal.volumeChange > 0 ? 'one extra set per workout' : 'a reminder to leave 2–3 reps in reserve'
  return `${proposal.reason} Suggested change: ${what} for your next ${preview.workouts} workouts. Your plan stays as it is unless you apply it.`
}

/**
 * POST /api/feedback/weekly-checkin
 * Saves this week's check-in and returns a suggestion built from the person's own record. The
 * suggestion is stored as a proposal; nothing in the plan changes until it is accepted with
 * POST /api/feedback/weekly-checkin/:id.
 */
export async function POST(request: NextRequest) {
  try {
    const userId = await verifySession(request)
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const parsed = checkinSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Send feltStrongerOrLighter and hadPainOrDiscomfort as true or false, and planEasyToFollow as 1-5' },
        { status: 400 }
      )
    }
    const feedback = parsed.data
    const now = new Date()
    // Monday 00:00 in the person's own zone (WRK-05); it used to be Monday in UTC.
    const tz = await getUserTimeZone(userId)
    const weekStart = zonedTime(weekStartKey(dayKey(now, tz)), 0, tz)

    const performance = await analyzeRecentPerformance(userId, 14, now)
    const proposal = proposeAdjustment(performance, feedback)

    const activePlan = await db.query.workoutPlans.findFirst({
      where: and(eq(workoutPlans.userId, userId), eq(workoutPlans.isActive, true)),
      columns: { id: true, planData: true },
    })
    const preview =
      activePlan?.planData && performance.plannedPerWeek && changesPlan(proposal)
        ? applyProposal(activePlan.planData as never, proposal, await completedOnPlan(userId, activePlan.id), performance.plannedPerWeek)
        : null
    const canApply = Boolean(preview && preview.workouts > 0 && (preview.changes.length > 0 || proposal.intensityChange !== 'maintain'))

    const adjustments: StoredAdjustments = {
      kind: proposal.kind,
      shouldDeload: proposal.shouldDeload,
      volumeChange: proposal.volumeChange,
      intensityChange: proposal.intensityChange,
      reason: proposal.reason,
      ...(proposal.careAdvice ? { careAdvice: proposal.careAdvice } : {}),
      status: canApply ? 'proposed' : 'info',
      planId: canApply ? activePlan!.id : null,
      ...(canApply ? { preview: { workouts: preview!.workouts, changes: preview!.changes } } : {}),
    }

    // A suggestion already applied this week stays applied: saving again updates the answers only,
    // so the same change can never be applied twice.
    const [existing] = await db
      .select({ adjustments: weeklyCheckins.adjustments, performanceData: weeklyCheckins.performanceData })
      .from(weeklyCheckins)
      .where(and(eq(weeklyCheckins.userId, userId), eq(weeklyCheckins.weekStart, weekStart)))
      .limit(1)
    const alreadyApplied = existing?.adjustments?.status === 'accepted'

    const values = alreadyApplied
      ? { ...feedback, updatedAt: now }
      : { ...feedback, adjustments, performanceData: storedPerformance(performance), updatedAt: now }

    const [row] = await db
      .insert(weeklyCheckins)
      .values({ userId, weekStart, ...feedback, adjustments, performanceData: storedPerformance(performance), createdAt: now, updatedAt: now })
      .onConflictDoUpdate({ target: [weeklyCheckins.userId, weeklyCheckins.weekStart], set: values })
      .returning({ id: weeklyCheckins.id, adjustments: weeklyCheckins.adjustments })

    // A check-in can earn the check-in badge (WRK-04); it never blocks saving.
    await awardAchievements(userId).catch((error) => console.error('Awarding achievements failed', error))
    const saved = row.adjustments as StoredAdjustments
    const message = alreadyApplied
      ? `Check-in updated. You already applied this week's suggestion: ${saved.reason}`
      : describe(proposal, preview, Boolean(activePlan))

    return NextResponse.json({
      checkinId: row.id,
      feedback,
      adjustments: saved,
      // Only when the person can still accept it: the exact sets that would change.
      proposal: !alreadyApplied && canApply ? { changes: preview!.changes, workouts: preview!.workouts } : null,
      message,
      careAdvice: saved.careAdvice ?? null,
      performanceData: {
        plannedPerWeek: performance.plannedPerWeek,
        completedSessions: performance.completedSessions,
        expectedSessions: performance.expectedSessions,
        windowDays: performance.windowDays,
        averageRPE: performance.averageRPE === null ? null : performance.averageRPE.toFixed(1),
        averageEnergy: performance.averageEnergy === null ? null : performance.averageEnergy.toFixed(1),
        completionRate: performance.completionRate === null ? null : `${Math.round(performance.completionRate * 100)}%`,
      },
    })
  } catch (error) {
    console.error('Error processing weekly check-in:', error)
    return NextResponse.json({ error: 'Failed to process check-in' }, { status: 500 })
  }
}
