// AI limits per plan. Kept apart from ai-quota.ts so pages in the browser can show them.
/**
 * AI Feature types with their default limits
 * Phase 1: Lock these quotas strictly
 */
export const AI_FEATURE_LIMITS = {
  free: {
    planner: 0, // Free users get NO AI planner
    chat: 0, // Free users get NO AI chat
    insights: 0, // Free users get NO AI insights
    edits: 0, // Free users get NO AI edits
  },
  paid: {
    planner: 2, // 2 AI plans per month
    chat: 25, // 25 chat messages per month
    insights: 4, // 4 AI insights per month (weekly)
    edits: 3, // 3 AI plan edits per month
  },
  // Admins run the service and need every feature without a pass. They keep a ceiling, so a
  // runaway loop on an admin account still cannot spend without bound.
  admin: {
    planner: 1000,
    chat: 1000,
    insights: 1000,
    edits: 1000,
  },
} as const

/** The day a monthly AI limit resets, written out ("1 January 2027") so it reads the same everywhere. */
export function resetDateLabel(resetAt: Date | string): string {
  return new Date(resetAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })
}
