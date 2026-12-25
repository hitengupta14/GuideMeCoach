import { db } from '@/db'
import { aiUsageQuotas, aiUsageLogs, users } from '@/db/schema'
import { eq, and, lt, lte, sql } from 'drizzle-orm'
import { AI_FEATURE_LIMITS } from './ai-quota-limits'

export { AI_FEATURE_LIMITS }

export type AIFeature = 'planner' | 'chat' | 'insights' | 'edits'

function limitFor(feature: AIFeature, isPremium: boolean, isAdmin = false): number {
  return (isAdmin ? AI_FEATURE_LIMITS.admin : isPremium ? AI_FEATURE_LIMITS.paid : AI_FEATURE_LIMITS.free)[feature]
}

async function isAdminAccount(userId: string): Promise<boolean> {
  const [row] = await db.select({ isAdmin: users.isAdmin }).from(users).where(eq(users.id, userId)).limit(1)
  return Boolean(row?.isAdmin)
}

/** The monthly limit for this person now: their plan's, or the admin ceiling. */
async function currentLimit(userId: string, feature: AIFeature, isPremium: boolean): Promise<number> {
  return limitFor(feature, isPremium, await isAdminAccount(userId))
}

/**
 * Get or create AI usage quota for a user and feature.
 *
 * The limit always follows the user's current plan. The stored `monthly_limit` is only a copy:
 * trusting it left people locked out after upgrading in the middle of a month.
 */
export async function getOrCreateQuota(
  userId: string,
  feature: AIFeature,
  isPremium: boolean
) {
  const limit = await currentLimit(userId, feature, isPremium)
  const row = await loadQuotaRow(userId, feature, limit)
  return { ...row, monthlyLimit: limit }
}

// The quota tables are created by migrations. If they are missing, AI calls fail (fail closed)
// instead of becoming unlimited (AI-12).
async function loadQuotaRow(userId: string, feature: AIFeature, limit: number) {
  const now = new Date()
  const resetDate = new Date(now.getFullYear(), now.getMonth() + 1, 1) // First day of next month

  const existing = await db.query.aiUsageQuotas.findFirst({
    where: and(eq(aiUsageQuotas.userId, userId), eq(aiUsageQuotas.feature, feature)),
  })

  if (existing) {
    if (new Date(existing.resetAt) > now) return existing
    // New month. Only the first request to see the old period resets it, so a parallel request
    // that already counted against the new period is not wiped out.
    const [updated] = await db
      .update(aiUsageQuotas)
      .set({ usedCount: 0, monthlyLimit: limit, resetAt: resetDate, updatedAt: now })
      .where(and(eq(aiUsageQuotas.id, existing.id), lte(aiUsageQuotas.resetAt, now)))
      .returning()
    if (updated) return updated
    const [current] = await db.select().from(aiUsageQuotas).where(eq(aiUsageQuotas.id, existing.id)).limit(1)
    return current
  }

  const [newQuota] = await db
    .insert(aiUsageQuotas)
    .values({ userId, feature, usedCount: 0, monthlyLimit: limit, resetAt: resetDate })
    .onConflictDoNothing()
    .returning()
  if (newQuota) return newQuota

  // Another request created it at the same moment; use that one.
  const [created] = await db
    .select()
    .from(aiUsageQuotas)
    .where(and(eq(aiUsageQuotas.userId, userId), eq(aiUsageQuotas.feature, feature)))
    .limit(1)
  return created
}

/**
 * Check if user has quota available for a feature
 * Returns { allowed: boolean, remaining: number, resetAt: Date }
 */
export async function checkQuota(
  userId: string,
  feature: AIFeature,
  isPremium: boolean
) {
  const quota = await getOrCreateQuota(userId, feature, isPremium)

  const remaining = Math.max(0, quota.monthlyLimit - quota.usedCount)
  const allowed = remaining > 0

  return {
    allowed,
    used: quota.usedCount,
    remaining,
    limit: quota.monthlyLimit,
    resetAt: quota.resetAt,
  }
}

export type QuotaStatus = { used: number; remaining: number; limit: number; resetAt: Date }

/**
 * Takes one credit before the model is called, in a single conditional UPDATE, so parallel
 * requests cannot go past the limit (AI-12). If the call then fails, give the credit back with
 * releaseQuota: a failure never costs the user (AI-06).
 */
export async function reserveQuota(
  userId: string,
  feature: AIFeature,
  isPremium: boolean
): Promise<{ allowed: true; quota: QuotaStatus } | { allowed: false; quota: QuotaStatus }> {
  const limit = await currentLimit(userId, feature, isPremium)
  const row = await loadQuotaRow(userId, feature, limit)
  const [updated] = await db
    .update(aiUsageQuotas)
    .set({ usedCount: sql`${aiUsageQuotas.usedCount} + 1`, monthlyLimit: limit, updatedAt: new Date() })
    .where(and(eq(aiUsageQuotas.id, row.id), lt(aiUsageQuotas.usedCount, limit)))
    .returning()
  const current = updated ?? row
  const quota = {
    used: current.usedCount,
    remaining: Math.max(0, limit - current.usedCount),
    limit,
    resetAt: current.resetAt,
  }
  return updated ? { allowed: true, quota } : { allowed: false, quota }
}

/** Gives back a credit taken by reserveQuota when the AI call failed or produced nothing usable. */
export async function releaseQuota(userId: string, feature: AIFeature) {
  await db
    .update(aiUsageQuotas)
    .set({ usedCount: sql`greatest(${aiUsageQuotas.usedCount} - 1, 0)`, updatedAt: new Date() })
    .where(and(eq(aiUsageQuotas.userId, userId), eq(aiUsageQuotas.feature, feature)))
}

/**
 * Runs an AI call with one reserved credit, and refunds it if the call throws.
 * Returns { allowed: false } without calling when the user has no credit left.
 */
export async function withQuota<T>(
  userId: string,
  feature: AIFeature,
  isPremium: boolean,
  call: () => Promise<T>
): Promise<{ allowed: true; value: T; quota: QuotaStatus } | { allowed: false; quota: QuotaStatus }> {
  const reservation = await reserveQuota(userId, feature, isPremium)
  if (!reservation.allowed) return reservation
  try {
    return { allowed: true, value: await call(), quota: reservation.quota }
  } catch (error) {
    await releaseQuota(userId, feature)
    throw error
  }
}

/**
 * Log AI usage for monitoring and cost tracking
 */
export async function logAIUsage({
  userId,
  feature,
  model,
  tokensUsed,
  estimatedCost,
  responseTime,
  success = true,
  errorMessage,
}: {
  userId: string
  feature: AIFeature
  model: string
  tokensUsed?: number
  estimatedCost?: number // in cents
  responseTime?: number // ms
  success?: boolean
  errorMessage?: string
}) {
  await db.insert(aiUsageLogs).values({
    userId,
    feature,
    model,
    tokensUsed,
    estimatedCost,
    responseTime,
    success,
    errorMessage: errorMessage?.slice(0, 500),
  })
}

/**
 * Get all quotas for a user (for display in UI)
 */
export async function getUserQuotas(userId: string, isPremium: boolean) {
  const features: AIFeature[] = ['planner', 'chat', 'insights', 'edits']

  const quotas = await Promise.all(
    features.map(async (feature) => {
      const quota = await getOrCreateQuota(userId, feature, isPremium)
      return {
        feature,
        used: quota.usedCount,
        limit: quota.monthlyLimit,
        remaining: Math.max(0, quota.monthlyLimit - quota.usedCount),
        resetAt: quota.resetAt,
      }
    })
  )

  return quotas
}
