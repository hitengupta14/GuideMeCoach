'use client'

import { useMutation } from '@tanstack/react-query'
import { Sparkles } from 'lucide-react'
import { csrfFetch } from '@/lib/csrf-client'
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus'
import { Button, ButtonLink, EmptyState, ErrorState, LockedState, Notice, Skeleton } from '@/components/ui'

interface Suggestion {
  exerciseName: string
  reason: string
  muscleGroups: string[]
  difficulty: string
}

interface ExerciseRecommendation {
  nextSuggestions: Suggestion[]
  alternativeExercises: Array<{
    exerciseName: string
    reason: string
    swapFor: string
  }>
  muscleBalanceWarning?: string | null
}

interface ExerciseRecommenderProps {
  /** Kept for existing callers; the API reads the user from the session. */
  userId?: string
  /** Exercises just done. Leave empty to use the exercises this user logged last. */
  lastExercises?: string[]
  availableEquipment?: string[]
  /** When given, each suggestion becomes a button that hands its name back. */
  onSelectExercise?: (exerciseName: string) => void
}

class RecommendationError extends Error {
  constructor(public kind: 'no-history' | 'quota' | 'busy' | 'failed') {
    super(kind)
  }
}

/**
 * Premium: AI suggestions for what to train next. Runs only when asked, because each run
 * uses one of the month's AI insights.
 */
export default function ExerciseRecommender({ lastExercises = [], availableEquipment, onSelectExercise }: ExerciseRecommenderProps) {
  const { isPremium, isLoading } = useSubscriptionStatus()

  const suggest = useMutation({
    mutationFn: async (): Promise<ExerciseRecommendation> => {
      const response = await csrfFetch('/api/exercises/recommendations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lastExercises, availableEquipment }),
      })
      if (response.ok) return response.json()
      const body = await response.json().catch(() => ({}))
      if (response.status === 400 && body?.code === 'NO_HISTORY') throw new RecommendationError('no-history')
      if (response.status === 403 && body?.quota) throw new RecommendationError('quota')
      if (response.status === 429) throw new RecommendationError('busy')
      throw new RecommendationError('failed')
    },
  })

  if (isLoading) return <Skeleton className="h-24 w-full" />

  if (!isPremium) {
    return (
      <LockedState feature="Exercise suggestions are part of Premium" action={<ButtonLink href="/pricing" variant="secondary">See Premium</ButtonLink>}>
        Premium suggests what to train next from the exercises you have logged and the equipment you have.
      </LockedState>
    )
  }

  if (suggest.isPending) {
    return (
      <div className="space-y-3" aria-busy="true">
        <p className="text-muted" role="status">Looking at your recent exercises…</p>
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    )
  }

  if (suggest.isError) {
    const kind = suggest.error instanceof RecommendationError ? suggest.error.kind : 'failed'
    if (kind === 'no-history') {
      return (
        <EmptyState title="Log a workout first" action={<ButtonLink href="/workouts" variant="secondary">Log a workout</ButtonLink>}>
          Suggestions are based on the exercises you have logged.
        </EmptyState>
      )
    }
    if (kind === 'quota') {
      return (
        <Notice tone="caution" title="This month's AI insights are used up">
          They reset at the start of your next billing month.
        </Notice>
      )
    }
    return (
      <ErrorState onRetry={() => suggest.mutate()}>
        {kind === 'busy' ? 'Too many requests just now. Try again in a little while.' : 'Suggestions could not be made.'}
      </ErrorState>
    )
  }

  const result = suggest.data
  if (!result) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-muted">
          Get a few exercises to try next, based on what you trained recently. Uses one of this month's AI insights.
        </p>
        <Button onClick={() => suggest.mutate()} icon={<Sparkles className="h-5 w-5" aria-hidden="true" />}>
          Suggest exercises
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {result.muscleBalanceWarning && <Notice tone="caution">{result.muscleBalanceWarning}</Notice>}

      {result.nextSuggestions?.length > 0 && (
        <section>
          <h3 className="font-display text-base font-bold text-fg">Try next</h3>
          <ul className="mt-2 space-y-2">
            {result.nextSuggestions.map((suggestion, idx) => {
              const body = (
                <>
                  <p className="font-semibold text-fg">{suggestion.exerciseName}</p>
                  <p className="mt-1 text-sm text-muted">{suggestion.reason}</p>
                  <p className="mt-2 text-xs text-muted">
                    {[suggestion.difficulty, suggestion.muscleGroups?.join(', ')].filter(Boolean).join('. ')}
                  </p>
                </>
              )
              return (
                <li key={idx}>
                  {onSelectExercise ? (
                    <button
                      type="button"
                      onClick={() => onSelectExercise(suggestion.exerciseName)}
                      className="w-full rounded-control bg-raised p-3 text-left hover:bg-line"
                    >
                      {body}
                    </button>
                  ) : (
                    <div className="rounded-control bg-raised p-3">{body}</div>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {result.alternativeExercises?.length > 0 && (
        <section>
          <h3 className="font-display text-base font-bold text-fg">Swaps to consider</h3>
          <ul className="mt-2 space-y-2">
            {result.alternativeExercises.map((alt, idx) => (
              <li key={idx} className="rounded-control border border-line p-3">
                <p className="font-semibold text-fg">
                  {alt.exerciseName} <span className="font-normal text-muted">instead of {alt.swapFor}</span>
                </p>
                <p className="mt-1 text-sm text-muted">{alt.reason}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-sm text-muted">
        Suggested by AI from your logged exercises. It cannot see your form; skip anything that hurts and ask a
        professional.
      </p>
      <Button variant="quiet" onClick={() => suggest.mutate()}>
        Suggest again
      </Button>
    </div>
  )
}
