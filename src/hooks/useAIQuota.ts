import { useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { AIFeature } from '@/lib/ai-quota'
import { resetDateLabel } from '@/lib/ai-quota-limits'

interface QuotaInfo {
  feature: AIFeature
  used: number
  limit: number
  remaining: number
  resetAt: Date
}

interface UserQuotas {
  isPremium: boolean
  quotas: QuotaInfo[]
}

/**
 * Hook to fetch and manage user quotas/subscription
 * Shows upgrade modal for free users trying to access AI features
 */
export const AI_QUOTAS_KEY = ['ai-quotas'] as const

class QuotaError extends Error {}

async function fetchQuotas(): Promise<UserQuotas> {
  const response = await fetch('/api/user/quotas', { credentials: 'include' })
  if (response.status === 401) throw new QuotaError('Please log in to access AI features')
  if (!response.ok) throw new QuotaError('Failed to fetch quotas')
  return response.json()
}

/**
 * The person's Premium state and AI allowances, from one shared React Query cache entry
 * (PERF-03): every screen using it shares one request, and buying Premium or using an AI
 * feature refreshes it everywhere through the same key.
 */
export function useAIQuota() {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: AI_QUOTAS_KEY,
    queryFn: fetchQuotas,
    staleTime: 30_000,
    retry: (count, err) => !(err instanceof QuotaError) && count < 2,
  })
  const quotas = query.data ?? null
  const loading = query.isLoading
  const error = query.error ? query.error.message : null

  /**
   * Check if user can access an AI feature
   * Returns { canAccess: boolean, message: string }
   */
  const canAccessFeature = useCallback(
    (feature: AIFeature) => {
      if (!quotas) {
        return {
          canAccess: false,
          message: 'Unable to verify subscription. Please try again.',
        }
      }

      // Free users cannot access any AI features
      if (!quotas.isPremium) {
        return {
          canAccess: false,
          message: 'Upgrade to Premium to access AI features',
        }
      }

      // Find quota for this feature
      const featureQuota = quotas.quotas.find((q) => q.feature === feature)
      if (!featureQuota) {
        return {
          canAccess: false,
          message: 'Feature not available',
        }
      }

      // Check if quota exceeded
      if (featureQuota.remaining <= 0) {
        return {
          canAccess: false,
          message: `${feature} quota exceeded. Resets on ${resetDateLabel(featureQuota.resetAt)}`,
        }
      }

      return {
        canAccess: true,
        message: `${featureQuota.remaining} uses remaining this month`,
      }
    },
    [quotas]
  )

  /**
   * Get remaining quota for a feature
   */
  const getRemaining = useCallback(
    (feature: AIFeature): number => {
      if (!quotas) return 0

      const featureQuota = quotas.quotas.find((q) => q.feature === feature)
      return featureQuota?.remaining || 0
    },
    [quotas]
  )

  /** Refresh quotas (call after using an AI feature). */
  const refreshQuotas = useCallback(() => queryClient.invalidateQueries({ queryKey: AI_QUOTAS_KEY }), [queryClient])

  return {
    quotas,
    loading,
    error,
    canAccessFeature,
    getRemaining,
    refreshQuotas,
  }
}
