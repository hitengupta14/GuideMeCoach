/**
 * Premium/Subscription Validation Utilities
 * Check user premium status, plan details, etc.
 */

import { db } from '@/db';
import { users } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { ADMIN_ACCESS_SOURCE, getPremiumStatus } from '@/lib/entitlements';

export type SubscriptionStatus = 'active' | 'expired' | 'none';
export type PlanType = 'premium' | 'premium-yearly' | 'none';

export interface UserSubscriptionStatus {
  isPremium: boolean;
  planType: PlanType;
  subscriptionEndsAt: Date | null;
  status: SubscriptionStatus;
  daysRemaining: number;
  isExpired: boolean;
  pendingPlanType: string | null;
  pendingPlanStartsAt: Date | null;
  cancelAtPeriodEnd: boolean;
  cancelledAt: Date | null;
  willRenew: boolean;
  /** An admin account: every feature is open without a pass. */
  isAdmin: boolean;
}

/**
 * Get user's current subscription status
 */
export async function getUserSubscriptionStatus(
  userId: string,
  known?: Awaited<ReturnType<typeof getPremiumStatus>>,
): Promise<UserSubscriptionStatus> {
  const now = new Date();
  const [user] = await db
    .select({
      id: users.id,
      pendingPlanType: users.pendingPlanType,
      pendingPlanStartsAt: users.pendingPlanStartsAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user) {
    return {
      isPremium: false,
      planType: 'none',
      subscriptionEndsAt: null,
      status: 'none',
      daysRemaining: 0,
      isExpired: false,
      pendingPlanType: null,
      pendingPlanStartsAt: null,
      cancelAtPeriodEnd: false,
      cancelledAt: null,
      willRenew: false,
      isAdmin: false,
    };
  }

  const premium = known ?? (await getPremiumStatus(userId));
  const subscriptionEndsAt = premium.subscriptionEndsAt;

  // Determine if subscription is active
  let status: SubscriptionStatus = 'none';
  let daysRemaining = 0;
  let isExpired = false;

  if (premium.source === ADMIN_ACCESS_SOURCE) {
    status = 'active';
  } else if (premium.isPremium && subscriptionEndsAt) {
    const timeRemaining = subscriptionEndsAt.getTime() - now.getTime();
    daysRemaining = Math.ceil(timeRemaining / (1000 * 60 * 60 * 24));

    if (daysRemaining > 0) {
      status = 'active';
    } else {
      status = 'expired';
      isExpired = true;
    }
  }

  const planType: PlanType = premium.isPremium ? (premium.planType === 'premium-yearly' ? 'premium-yearly' : 'premium') : 'none';

  // Premium is a prepaid pass (PAY-07): it never renews, so there is nothing to cancel. The
  // fields stay in the response for older app versions, always false.
  const cancelAtPeriodEnd = false
  const cancelledAt: Date | null = null
  const willRenew = false

  return {
    isPremium: premium.isPremium && !isExpired,
    planType,
    subscriptionEndsAt,
    status,
    daysRemaining,
    isExpired,
    pendingPlanType: user.pendingPlanType,
    pendingPlanStartsAt: user.pendingPlanStartsAt,
    cancelAtPeriodEnd,
    cancelledAt,
    willRenew,
    isAdmin: premium.source === ADMIN_ACCESS_SOURCE,
  };
}

/**
 * Check if user can access a specific premium feature
 */
export async function canAccessPremiumFeature(userId: string): Promise<boolean> {
  const status = await getUserSubscriptionStatus(userId);
  return status.isPremium && status.status === 'active';
}

/**
 * Get premium feature access info for frontend
 */
/** `known` is a getPremiumStatus result the caller already has, to save a query. */
export async function getPremiumAccessInfo(userId: string, known?: Awaited<ReturnType<typeof getPremiumStatus>>) {
  const status = await getUserSubscriptionStatus(userId, known);

  return {
    hasAccess: status.isPremium && status.status === 'active',
    isPremium: status.isPremium,
    planType: status.planType,
    subscriptionEndsAt: status.subscriptionEndsAt?.toISOString(),
    daysRemaining: status.daysRemaining,
    isExpired: status.isExpired,
    message: getStatusMessage(status),
    pendingPlanType: status.pendingPlanType,
    pendingPlanStartsAt: status.pendingPlanStartsAt?.toISOString(),
    cancelAtPeriodEnd: status.cancelAtPeriodEnd,
    cancelledAt: status.cancelledAt?.toISOString() ?? null,
    willRenew: status.willRenew,
    isAdmin: status.isAdmin,
  };
}

function getStatusMessage(status: UserSubscriptionStatus): string {
  if (status.status === 'active' && status.isAdmin) return 'Admin account: every feature is included, no pass needed.'
  if (status.status === 'active' && status.subscriptionEndsAt) {
    const until = status.subscriptionEndsAt.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })
    return `Premium until ${until}. It does not renew.`
  }
  if (status.isExpired) return 'Your Premium pass has ended. Buy another pass to use the AI features again.'
  return 'You are on the free plan.'
}

/**
 * Determine if user can upgrade their plan
 * (can upgrade if currently on monthly to yearly)
 */
export function canUpgradePlan(currentPlan: PlanType): boolean {
  // Can upgrade from monthly to yearly
  return currentPlan === 'premium';
}

/**
 * Calculate when new plan will activate
 */
export function getNewPlanActivationDate(currentSubscriptionEndsAt: Date | null): Date {
  if (!currentSubscriptionEndsAt) {
    return new Date(); // Immediate if no current plan
  }
  return new Date(currentSubscriptionEndsAt);
}
