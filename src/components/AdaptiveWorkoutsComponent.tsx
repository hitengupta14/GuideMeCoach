'use client'

import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle, TrendingUp, Zap } from 'lucide-react'
import { ButtonLink, EmptyState, ErrorState, Notice, Skeleton } from '@/components/ui'

interface Recommendation {
  shouldDeload: boolean
  deloadRecommendation?: string | null
  volumeAdjustment: {
    current: string
    recommended: string
    change: number
    rationale: string
  }
  intensityAdjustment: {
    current: string
    recommended: string
    rationale: string
  }
  exerciseSwaps: Array<{
    from: string
    to: string
    reason: string
  }>
  recoveryFocus: string[]
  motivationalTip: string
}

interface Stats {
  totalWorkouts: number
  averageRecovery: number
  currentStreak: number
  lastWorkout: string | null
}

type AdaptiveResponse = {
  recommendations: Recommendation | null
  needsMoreWorkouts?: boolean
  minimumWorkouts?: number
  stats: Stats
}

// userId stays in the props for existing callers; the API reads the user from the session.
export default function AdaptiveWorkoutsComponent(_props: { userId: string }) {
  const query = useQuery({
    queryKey: ['adaptive-recommendations'],
    queryFn: async (): Promise<AdaptiveResponse> => {
      const response = await fetch('/api/workouts/adaptive-recommendations', { credentials: 'include' })
      if (!response.ok) throw new Error('Request failed')
      return response.json()
    },
    retry: 1,
  })

  if (query.isPending) {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    )
  }

  if (query.isError) {
    return (
      <ErrorState onRetry={() => query.refetch()} retrying={query.isFetching}>
        Your workout suggestions could not be loaded.
      </ErrorState>
    )
  }

  const { recommendations, stats } = query.data

  if (!recommendations) {
    const minimum = query.data.minimumWorkouts ?? 3
    return (
      <EmptyState
        title="Log a few workouts first"
        action={<ButtonLink href="/workouts" variant="secondary">Log a workout</ButtonLink>}
      >
        Suggestions start after {minimum} finished workouts in 30 days. You have {stats.totalWorkouts} so far.
      </EmptyState>
    )
  }

  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-3 gap-3">
        <Stat label="Workouts, 30 days" value={stats.totalWorkouts} />
        <Stat label="Recovery" value={`${stats.averageRecovery}/10`} />
        <Stat label="Streak" value={`${stats.currentStreak} ${stats.currentStreak === 1 ? 'day' : 'days'}`} />
      </dl>

      {recommendations.shouldDeload && (
        <Notice tone="caution" title="A lighter week is recommended">
          {recommendations.deloadRecommendation}
        </Notice>
      )}

      <p className="flex items-start gap-2 text-fg">
        <Zap className="mt-0.5 h-5 w-5 shrink-0 text-action" aria-hidden="true" />
        {recommendations.motivationalTip}
      </p>

      <Adjustment
        icon={<TrendingUp className="h-5 w-5 text-info" aria-hidden="true" />}
        title="Volume"
        recommended={recommendations.volumeAdjustment.recommended}
        rationale={
          <>
            {recommendations.volumeAdjustment.change !== 0 && (
              <span className="tabular font-semibold">
                {recommendations.volumeAdjustment.change > 0 ? '+' : ''}
                {recommendations.volumeAdjustment.change}%.{' '}
              </span>
            )}
            {recommendations.volumeAdjustment.rationale}
          </>
        }
      />

      <Adjustment
        icon={<Zap className="h-5 w-5 text-caution" aria-hidden="true" />}
        title="Intensity"
        recommended={recommendations.intensityAdjustment.recommended}
        rationale={recommendations.intensityAdjustment.rationale}
      />

      {recommendations.exerciseSwaps?.length > 0 && (
        <section>
          <h3 className="font-display text-base font-bold text-fg">Exercise changes</h3>
          <ul className="mt-2 space-y-2">
            {recommendations.exerciseSwaps.map((swap, idx) => (
              <li key={idx} className="rounded-control bg-raised p-3">
                <p className="font-semibold text-fg">
                  {swap.from} <span className="text-muted">to</span> {swap.to}
                </p>
                <p className="mt-1 text-sm text-muted">{swap.reason}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {recommendations.recoveryFocus?.length > 0 && (
        <section>
          <h3 className="font-display text-base font-bold text-fg">Recovery</h3>
          <ul className="mt-2 space-y-2">
            {recommendations.recoveryFocus.map((focus, idx) => (
              <li key={idx} className="flex items-center gap-2 text-fg">
                <CheckCircle className="h-5 w-5 shrink-0 text-success" aria-hidden="true" />
                {focus}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-sm text-muted">
        Based on the workouts you have logged. They change as you log more. Stop and get checked by a
        professional if anything hurts.
      </p>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-control bg-raised p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="tabular mt-1 font-display text-xl font-bold text-fg">{value}</dd>
    </div>
  )
}

function Adjustment({
  icon,
  title,
  recommended,
  rationale,
}: {
  icon: ReactNode
  title: string
  recommended: string
  rationale: ReactNode
}) {
  return (
    <section className="rounded-control border border-line p-4">
      <h3 className="flex items-center gap-2 font-display text-base font-bold text-fg">
        {icon}
        {title}
      </h3>
      <p className="mt-2 font-semibold text-fg">{recommended}</p>
      <p className="mt-1 text-sm text-muted">{rationale}</p>
    </section>
  )
}
