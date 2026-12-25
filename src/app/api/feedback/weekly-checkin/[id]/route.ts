import { NextRequest, NextResponse } from 'next/server'
import { and, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '@/db'
import { weeklyCheckins, workoutPlans } from '@/db/schema'
import { verifySession } from '@/lib/auth-helpers'
import { applyProposal, completedOnPlan, plannedDaysPerWeek } from '@/lib/planner/adaptive'

const decisionSchema = z.object({ decision: z.enum(['accept', 'dismiss']) })
const uuid = z.string().uuid()
/** A suggestion is about the week it was made in; after that it is out of date. */
const PROPOSAL_DAYS = 8

type StoredAdjustments = NonNullable<typeof weeklyCheckins.$inferSelect.adjustments>

/**
 * POST /api/feedback/weekly-checkin/:id  { decision: 'accept' | 'dismiss' }
 * Accepting applies the check-in's suggestion to the person's next week of workouts in their
 * active plan, once; dismissing records that they kept the plan as it was.
 */
export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  try {
    const userId = await verifySession(request)
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { id } = await props.params
    const parsed = decisionSchema.safeParse(await request.json().catch(() => null))
    if (!uuid.safeParse(id).success || !parsed.success) {
      return NextResponse.json({ error: "Send decision: 'accept' or 'dismiss'" }, { status: 400 })
    }
    const { decision } = parsed.data

    const result = await db.transaction(async (tx) => {
      // Locks the row, so two clicks cannot both apply the change.
      const [checkin] = await tx
        .select()
        .from(weeklyCheckins)
        .where(and(eq(weeklyCheckins.id, id), eq(weeklyCheckins.userId, userId)))
        .for('update')
      if (!checkin) return { status: 404, body: { error: 'Check-in not found' } }

      const adj = checkin.adjustments as StoredAdjustments | null
      if (adj?.status !== 'proposed' || !adj.planId) {
        return { status: 409, body: { error: 'This check-in has no suggestion waiting for a decision', adjustments: adj } }
      }
      const created = checkin.createdAt ?? checkin.updatedAt
      if (created && Date.now() - created.getTime() > PROPOSAL_DAYS * 86_400_000) {
        return { status: 409, body: { error: 'This suggestion is out of date. Do this week’s check-in for a new one.' } }
      }

      const decidedAt = new Date().toISOString()
      if (decision === 'dismiss') {
        const adjustments: StoredAdjustments = { ...adj, status: 'dismissed', decidedAt }
        await tx.update(weeklyCheckins).set({ adjustments, updatedAt: new Date() }).where(eq(weeklyCheckins.id, id))
        return { status: 200, body: { adjustments, message: 'Kept your plan as it is.' } }
      }

      const [plan] = await tx
        .select({ id: workoutPlans.id, planData: workoutPlans.planData, isActive: workoutPlans.isActive })
        .from(workoutPlans)
        .where(and(eq(workoutPlans.id, adj.planId), eq(workoutPlans.userId, userId)))
        .for('update')
      const perWeek = plan?.isActive ? plannedDaysPerWeek(plan.planData) : null
      if (!plan || !plan.isActive || !plan.planData || !perWeek) {
        return { status: 409, body: { error: 'Your active plan has changed since this suggestion. Do a new check-in.' } }
      }

      const { planData, changes, workouts } = applyProposal(
        plan.planData as never,
        { volumeChange: adj.volumeChange, intensityChange: adj.intensityChange as 'reduce' | 'maintain' | 'increase' },
        await completedOnPlan(userId, plan.id),
        perWeek
      )
      await tx
        .update(workoutPlans)
        .set({ planData: planData as typeof workoutPlans.$inferInsert.planData, updatedAt: sql`now()` })
        .where(eq(workoutPlans.id, plan.id))
      const adjustments: StoredAdjustments = { ...adj, status: 'accepted', decidedAt, appliedChanges: changes }
      await tx.update(weeklyCheckins).set({ adjustments, updatedAt: new Date() }).where(eq(weeklyCheckins.id, id))
      return {
        status: 200,
        body: {
          adjustments,
          changes,
          message: `Applied to your next ${workouts} workouts${changes.length ? `: ${changes.length} set ${changes.length === 1 ? 'change' : 'changes'}` : ''}.`,
        },
      }
    })

    return NextResponse.json(result.body, { status: result.status })
  } catch (error) {
    console.error('Error deciding weekly check-in suggestion:', error)
    return NextResponse.json({ error: 'Failed to save your decision' }, { status: 500 })
  }
}
