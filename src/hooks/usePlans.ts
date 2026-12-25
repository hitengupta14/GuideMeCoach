'use client'

import { useQuery } from '@tanstack/react-query'
import type { Currency, PlanOffer, PricingTier } from '@/lib/plans'

export interface PlansData {
  tier: PricingTier
  currency: Currency
  reason: string
  renews: false
  refundPolicy: string
  plans: PlanOffer[]
}

/** The passes this person would be charged for, decided on the server (PAY-08). */
export function usePlans() {
  return useQuery({
    queryKey: ['subscription-plans'],
    queryFn: async (): Promise<PlansData> => {
      const res = await fetch('/api/v1/subscription/plans', { credentials: 'include' })
      if (!res.ok) throw new Error('Could not load prices')
      return (await res.json()).data
    },
    staleTime: 10 * 60 * 1000,
  })
}
