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
} as const
