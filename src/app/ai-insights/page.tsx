'use client'

import AdaptiveWorkoutsComponent from '@/components/AdaptiveWorkoutsComponent'
import ExerciseRecommender from '@/components/ExerciseRecommender'
import ProgressInsightsComponent from '@/components/ProgressInsightsComponent'
import { useSession } from '@/hooks/useSession'
import { PremiumPageGuard } from '@/components/PremiumPageGuard'
import { ButtonLink, LockedState, PageHeader, Panel, Skeleton } from '@/components/ui'

/**
 * Coach → Insights. Holds what used to sit on /dashboard: adaptive workout suggestions and
 * exercise recommendations work for everyone (rule-based for free accounts), and the weekly
 * AI insights stay Premium, shown as a locked panel rather than hiding the whole page.
 */
export default function InsightsPage() {
  const { user, isLoading } = useSession()

  if (isLoading) {
    return (
      <div className="mx-auto max-w-content space-y-4 px-4 py-8" aria-busy="true">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-48 w-full" />
      </div>
    )
  }

  if (!user) return null

  return (
    <div className="mx-auto max-w-content space-y-6 px-4 py-8">
      <PageHeader
        title="Insights"
        description="Suggestions built from the workouts you have logged and the equipment in your profile."
      />

      <Panel title="Weekly insights" description="A summary of your training, trends and possible plateaus.">
        <PremiumPageGuard
          featureName="Weekly insights"
          fallback={
            <LockedState feature="Weekly insights are part of Premium" action={<ButtonLink href="/pricing">See Premium</ButtonLink>}>
              Premium reads your logged workouts each week and points out what is improving and what has stalled.
            </LockedState>
          }
        >
          <ProgressInsightsComponent userId={user.id} />
        </PremiumPageGuard>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Adjusting your workouts">
          <AdaptiveWorkoutsComponent userId={user.id} />
        </Panel>
        <Panel title="Exercises to try next">
          <ExerciseRecommender availableEquipment={user.availableEquipment || undefined} />
        </Panel>
      </div>
    </div>
  )
}
