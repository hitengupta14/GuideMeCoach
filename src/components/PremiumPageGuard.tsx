'use client'

import { useRouter } from 'next/navigation'
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus'
import { ReactNode } from 'react'

interface PremiumPageGuardProps {
  children: ReactNode
  featureName: string
  fallback?: ReactNode
}

export function PremiumPageGuard({
  children,
  featureName,
  fallback,
}: PremiumPageGuardProps) {
  const router = useRouter()
  const { isPremium, isLoading } = useSubscriptionStatus()

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="animate-pulse text-center">
          <div className="w-20 h-20 bg-line rounded-full mx-auto mb-4" />
          <p className="text-muted">Loading...</p>
        </div>
      </div>
    )
  }

  if (!isPremium) {
    return (
      fallback || (
        <div className="min-h-screen flex items-center justify-center p-4">
          <div className="max-w-md rounded-xl bg-surface shadow-lg p-8 text-center">
            <h1 className="text-2xl font-bold text-fg mb-4">{featureName}</h1>
            <p className="text-muted mb-8">
              {featureName} is part of Premium. The pricing page lists what Premium includes and what it costs.
            </p>
            <div className="space-y-3">
              <button
                onClick={() => router.push('/pricing')}
                className="block w-full px-6 py-3 bg-action-fill text-on-action rounded-lg font-semibold hover:bg-action-fill/90 transition-colors"
              >
                See Premium
              </button>
              <button
                onClick={() => router.back()}
                className="block w-full px-6 py-3 bg-raised text-fg rounded-lg font-semibold hover:bg-line transition-colors"
              >
                Go back
              </button>
            </div>
          </div>
        </div>
      )
    )
  }

  return <>{children}</>
}
