'use client'

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Sparkles, ListChecks, History, Lock } from 'lucide-react'
import { useSession } from '@/hooks/useSession'
import AIPlannerForm from '@/components/AIPlannerForm'
import CustomPlannerComponent from '@/components/CustomPlannerComponent'
import UpgradeModal from '@/components/UpgradeModal'
import { useAIQuota } from '@/hooks/useAIQuota'
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus'
import { PremiumPageGuard } from '@/components/PremiumPageGuard'

function UnifiedPlannerContent() {
  const [mode, setMode] = useState<'ai' | 'custom'>('ai')
  const [showUpgradeModal, setShowUpgradeModal] = useState(false)
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user, isLoading } = useSession({ required: true })
  const { hasAccess, isLoading: subLoading } = useSubscriptionStatus()
  const { quotas } = useAIQuota()

  useEffect(() => {
    if (!isLoading && user) {
      // Check if mode was specified in URL
      const modeParam = searchParams?.get('mode')
      if (modeParam === 'custom') {
        setMode('custom')
      } else if (modeParam === 'ai' && !user.isPremium) {
        // Show upgrade modal if free user tries to access AI planner
        setShowUpgradeModal(true)
      }
    }
  }, [isLoading, user, searchParams])

  if (isLoading || subLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-action-fill mx-auto mb-4"></div>
          <p className="text-muted">Loading...</p>
        </div>
      </div>
    )
  }

  if (!user) {
    return null
  }

  // If trying to access AI planner without premium, block it
  if (mode === 'ai' && !hasAccess) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="max-w-md rounded-xl bg-surface shadow-lg p-8 text-center">
          <h1 className="text-2xl font-bold text-fg mb-4">AI Workout Planner</h1>
          <p className="text-muted mb-8">
            Get a personalized AI-generated workout plan tailored to your goals and experience level. Upgrade to Premium to unlock this feature.
          </p>
          <div className="space-y-3">
            <button
              onClick={() => router.push('/pricing')}
              className="block w-full px-6 py-3 bg-action-fill text-on-action rounded-lg font-semibold hover:bg-action-fill/90 transition-colors"
            >
              Upgrade to Premium
            </button>
            <button
              onClick={() => setMode('custom')}
              className="block w-full px-6 py-3 bg-raised text-fg rounded-lg font-semibold hover:bg-line transition-colors"
            >
              Use Custom Planner
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen py-8">
      <div className="max-w-7xl mx-auto px-4">
        {/* Header with History Link */}
        <div className="flex justify-between items-start mb-8">
          <div className="text-center flex-1">
            <h1 className="text-4xl font-bold text-fg mb-4">Workout Planner</h1>
            <p className="text-xl text-muted max-w-2xl mx-auto">
              Choose between AI-generated personalized plans or build your own custom workout routine
            </p>
          </div>
          <Link
            href="/planner/history"
            className="bg-action-fill hover:bg-action-fill/90 text-on-action px-4 py-2 rounded-lg font-semibold transition-colors whitespace-nowrap"
          >
            <span className="inline-flex items-center gap-2">
              <History className="w-4 h-4" aria-hidden="true" />
              View History
            </span>
          </Link>
        </div>

        {/* Mode Selector */}
        <div className="bg-surface rounded-lg shadow-lg p-1 mb-8 inline-flex w-full sm:w-auto">
          <button
            onClick={() => !hasAccess ? setShowUpgradeModal(true) : setMode('ai')}
            aria-pressed={mode === 'ai'}
            className={`flex-1 px-6 py-4 rounded-lg font-semibold transition-all ${
              mode === 'ai'
                ? 'bg-action-fill text-on-action shadow-md'
                : 'bg-surface text-fg hover:text-fg'
            }`}
            disabled={!hasAccess}
          >
            <span className="inline-flex items-center gap-2">
              <Sparkles className="w-5 h-5" aria-hidden="true" />
              AI Generation
              {!hasAccess && <Lock className="w-4 h-4 text-action" aria-hidden="true" />}
            </span>
          </button>

          <button
            onClick={() => setMode('custom')}
            aria-pressed={mode === 'custom'}
            className={`flex-1 px-6 py-4 rounded-lg font-semibold transition-all ${
              mode === 'custom'
                ? 'bg-action-fill text-on-action shadow-md'
                : 'bg-surface text-fg hover:text-fg'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <ListChecks className="w-5 h-5" aria-hidden="true" />
              Custom Planner
            </span>
          </button>
        </div>

        {/* Mode Descriptions */}
        <div className="grid md:grid-cols-2 gap-4 mb-8">
          <div
            className={`p-4 rounded-lg border-2 transition-all ${
              mode === 'ai'
                ? 'border-action-fill bg-action-fill/10'
                : 'border-line bg-raised opacity-60'
            }`}
          >
            <h2 className="font-semibold text-fg mb-1">
              AI Generation {!hasAccess && <span className="text-xs">Premium</span>}
            </h2>
            <p className="text-sm text-muted">
              Let our AI create a personalized plan based on your goals, experience level, and equipment.
            </p>
          </div>

          <div
            className={`p-4 rounded-lg border-2 transition-all ${
              mode === 'custom'
                ? 'border-action-fill bg-action-fill/10'
                : 'border-line bg-raised opacity-60'
            }`}
          >
            <h2 className="font-semibold text-fg mb-1">Custom Planner</h2>
            <p className="text-sm text-muted">
              Hand-pick exercises from our library and build your own plan week by week, set by set.
            </p>
          </div>
        </div>

        {/* Content */}
        <div className="bg-surface rounded-lg shadow-lg overflow-hidden">
          <UpgradeModal
            isOpen={showUpgradeModal && mode === 'ai'}
            onClose={() => setShowUpgradeModal(false)}
            feature="planner"
          />
          {mode === 'ai' ? (
            <div className="p-8">
              <AIPlannerForm />
            </div>
          ) : (
            <div className="p-8">
              <CustomPlannerComponent />
            </div>
          )}
        </div>

        {/* Features Section */}
        <div className="mt-12 grid md:grid-cols-3 gap-6">
          <div className="bg-surface p-6 rounded-lg shadow">
            <h3 className="font-semibold text-fg mb-2">Smart Exercise Selection</h3>
            <p className="text-muted text-sm">
              {mode === 'ai'
                ? 'AI automatically selects exercises that match your goals and experience level'
                : 'Browse all available exercises with detailed information and form cues'}
            </p>
          </div>

          <div className="bg-surface p-6 rounded-lg shadow">
            <h3 className="font-semibold text-fg mb-2">Progressive Overload</h3>
            <p className="text-muted text-sm">
              {mode === 'ai'
                ? 'Built-in progression strategy to continuously challenge your muscles'
                : 'Customize sets, reps, and rest periods for progressive training'}
            </p>
          </div>

          <div className="bg-surface p-6 rounded-lg shadow">
            <h3 className="font-semibold text-fg mb-2">Save & Track</h3>
            <p className="text-muted text-sm">
              Save your plans and track your progress over multiple weeks
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function UnifiedPlannerPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-action-fill mx-auto mb-4"></div>
          <p className="text-muted">Loading...</p>
        </div>
      </div>
    }>
      <UnifiedPlannerContent />
    </Suspense>
  )
}
