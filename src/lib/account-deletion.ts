import 'server-only'

import { eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  aiUsageLogs,
  aiUsageQuotas,
  chatConversations,
  chatMessages,
  entitlements,
  favoriteExercises,
  measurementEntries,
  notificationPreferences,
  painEntries,
  pushTokens,
  refreshTokens,
  sorenessEntries,
  userAchievements,
  userMedicalHistory,
  users,
  weeklyCheckins,
  workoutLogs,
  workoutPlans,
  workoutSessions,
  workoutSets,
} from '@/db/schema'
import { mobileSessions, subscriptions, videos, wearableConnections, wearableData } from '@/db/schema-mobile'

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/**
 * What deleting an account keeps, and why (see docs/DEPLOYMENT.md, "Account deletion"):
 * - payments, payment_orders and subscription_history: financial records the business must keep.
 *   They are detached from the person (no name or email remains on the user row). A permanent
 *   delete keeps payments and payment orders without a user, and removes subscription history.
 * - admin_activity_logs: the audit trail of staff actions.
 * Everything else that belongs to the person is deleted.
 */
const PERSONAL_TABLES = [
  workoutSets,
  workoutLogs,
  workoutSessions,
  workoutPlans,
  painEntries,
  sorenessEntries,
  measurementEntries,
  userMedicalHistory,
  weeklyCheckins,
  chatMessages,
  chatConversations,
  aiUsageLogs,
  aiUsageQuotas,
  favoriteExercises,
  userAchievements,
  notificationPreferences,
  pushTokens,
  refreshTokens,
  entitlements,
  wearableData,
  wearableConnections,
  mobileSessions,
  subscriptions,
  videos,
] as const

/**
 * Deletes everything personal about a user and anonymises the user row, in one transaction.
 * The row itself stays (marked deleted) so kept financial records still have something to
 * point to. Returns how many uploaded video files remain in storage and must be removed there.
 */
export async function eraseAccount(userId: string, reason: string): Promise<{ storedVideoFiles: number }> {
  return db.transaction(async (tx) => {
    const [{ count }] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(videos)
      .where(eq(videos.userId, userId))

    await deletePersonalRows(tx, userId)

    const now = new Date()
    await tx
      .update(users)
      .set({
        status: 'deleted',
        deletedAt: now,
        deletedReason: reason,
        updatedAt: now,
        isPremium: false,
        subscriptionEndsAt: null,
        pendingPlanType: null,
        pendingPlanStartsAt: null,
        email: `deleted_${userId}@deleted.local`,
        name: null,
        passwordHash: null,
        emailVerified: false,
        emailVerificationToken: null,
        emailVerificationTokenExpiry: null,
        passwordResetToken: null,
        passwordResetTokenExpiry: null,
        height: null,
        weight: null,
        age: null,
        gender: null,
        experienceLevel: null,
        goals: null,
        medicalConditions: null,
        availableEquipment: null,
        timeAvailability: null,
        preferredLocation: null,
        weakAreas: null,
        painAreas: null,
        currentWeight: null,
        targetWeight: null,
        billingCountry: null,
        pricingTier: null,
        isAdmin: false,
        adminRole: null,
      })
      .where(eq(users.id, userId))

    return { storedVideoFiles: count }
  })
}

/**
 * Removes the user row too. Payments and payment orders stay, without a user.
 */
export async function eraseAccountPermanently(userId: string): Promise<{ storedVideoFiles: number }> {
  return db.transaction(async (tx) => {
    const [{ count }] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(videos)
      .where(eq(videos.userId, userId))
    await deletePersonalRows(tx, userId)
    await tx.delete(users).where(eq(users.id, userId))
    return { storedVideoFiles: count }
  })
}

async function deletePersonalRows(tx: Tx, userId: string) {
  for (const table of PERSONAL_TABLES) {
    await tx.delete(table).where(eq((table as any).userId, userId))
  }
}
