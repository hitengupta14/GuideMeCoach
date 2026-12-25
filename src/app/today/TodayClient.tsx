'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Play } from 'lucide-react'
import { useSession } from '@/hooks/useSession'
import { csrfFetch } from '@/lib/csrf-client'
import type { OpenWorkout } from '@/lib/workout-sessions'
import { Button, ButtonLink, EmptyState, ErrorState, Notice, PageHeader, Panel, Skeleton, useConfirm } from '@/components/ui'
import { LocalTime } from '@/components/ui/LocalTime'

type PlanExercise = {
  exerciseId: string
  exerciseName?: string
  exerciseSlug?: string
  sets: number
  reps: string
  restSeconds: number
  notes?: string
}

type TodayResponse = {
  hasActivePlan: boolean
  openWorkout?: OpenWorkout | null
  /** Get checked or rest: from a warning sign or strong pain logged this week. */
  careAdvice?: string | null
  plan?: { id: string; name: string; description: string | null; durationWeeks: number | null }
  nextWorkout?: {
    weekNumber: number
    dayNumber: number
    dayName: string
    focusMuscles: string[]
    exercises: PlanExercise[]
    dayIndex: number
    totalDays: number
    completedSessionsForPlan: number
  }
  error?: string
}

function slugify(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^\w-]/g, '')
}


/** Today: the one thing to do next, startable in a tap. */
export default function TodayClient() {
  const router = useRouter()
  const { user, isLoading } = useSession({ required: true })

  const today = useQuery({
    queryKey: ['today'],
    queryFn: async (): Promise<TodayResponse> => {
      const res = await fetch('/api/today', { credentials: 'include' })
      if (!res.ok) throw new Error('Request failed')
      return res.json()
    },
    enabled: Boolean(user),
  })

  if (isLoading || (user && today.isPending)) {
    return (
      <div className="mx-auto max-w-reading space-y-4 px-4 py-8" aria-busy="true">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (!user) return null

  const firstName = user.name?.split(' ')[0]
  const data = today.data

  const start = () => {
    const next = data?.nextWorkout
    if (!next || !data?.plan) return
    sessionStorage.setItem(
      'workoutExercises',
      JSON.stringify(
        next.exercises.map((ex) => ({
          exerciseId: ex.exerciseId,
          exerciseName: ex.exerciseName || 'Exercise',
          sets: ex.sets,
          reps: ex.reps,
          restSeconds: ex.restSeconds,
        }))
      )
    )
    sessionStorage.setItem('workoutMeta', JSON.stringify({ dayName: next.dayName, planId: data.plan.id }))
    router.push('/workouts')
  }

  return (
    <div className="mx-auto max-w-reading space-y-6 px-4 py-8">
      <PageHeader title="Today" description={firstName ? `Hi ${firstName}.` : undefined} />

      {today.isError || !data ? (
        <ErrorState onRetry={() => today.refetch()} retrying={today.isFetching}>
          Today’s workout could not be loaded. You can still{' '}
          <Link href="/workouts" className="font-semibold text-fg underline">
            log a workout
          </Link>
          .
        </ErrorState>
      ) : (
        <>
          {data.careAdvice && (
            <Notice tone="caution" title="Check before you train">
              {data.careAdvice}{' '}
              <Link href="/recovery" className="font-semibold underline">
                See recovery
              </Link>
            </Notice>
          )}

          {data.openWorkout && <OpenWorkoutPanel workout={data.openWorkout} onResume={data.openWorkout.resumesNext ? start : undefined} />}

          {!data.hasActivePlan ? (
            <EmptyState
              title="No plan yet"
              action={
                <div className="flex flex-wrap gap-3">
                  <ButtonLink href="/planner/unified">Make a plan</ButtonLink>
                  <ButtonLink href="/workouts" variant="secondary">
                    Log a workout without one
                  </ButtonLink>
                </div>
              }
            >
              A plan tells you what to train each day. Make one in a few minutes, or log what you do as you go.
            </EmptyState>
          ) : data.error || !data.nextWorkout ? (
            <Notice tone="caution" title="Your plan has no workout days">
              Open <Link href="/planner/unified" className="font-semibold underline">your plan</Link> to add days, or
              pick another plan.
            </Notice>
          ) : (
            <NextWorkout data={data} onStart={start} resumes={Boolean(data.openWorkout?.resumesNext)} />
          )}
        </>
      )}
    </div>
  )
}

function NextWorkout({ data, onStart, resumes }: { data: TodayResponse; onStart: () => void; resumes: boolean }) {
  const next = data.nextWorkout!
  const empty = next.exercises.length === 0
  return (
    <Panel>
      <p className="tabular text-sm text-muted">
        {data.plan!.name}. Day {next.dayIndex + 1} of {next.totalDays}.
      </p>
      <h2 className="mt-1 font-display text-title text-fg">{next.dayName}</h2>
      {next.focusMuscles?.length > 0 && <p className="mt-1 text-muted">{next.focusMuscles.join(', ')}</p>}

      <Button
        className="mt-5"
        size="lg"
        fullWidth
        disabled={empty}
        onClick={onStart}
        icon={<Play className="h-5 w-5" aria-hidden="true" />}
      >
        {resumes ? 'Carry on workout' : 'Start workout'}
      </Button>

      {empty ? (
        <p className="mt-4 text-muted">This day has no exercises yet. Add some in your plan.</p>
      ) : (
        <ol className="mt-5 divide-y">
          {next.exercises.map((ex, idx) => {
            const name = ex.exerciseName || 'Exercise'
            const slug = ex.exerciseSlug || (ex.exerciseName ? slugify(ex.exerciseName) : null)
            return (
              <li key={`${ex.exerciseId}-${idx}`} className="flex items-baseline justify-between gap-4 py-3">
                <span className="min-w-0">
                  {slug ? (
                    <Link href={`/exercises/${slug}`} className="font-semibold text-fg underline-offset-4 hover:underline">
                      {name}
                    </Link>
                  ) : (
                    <span className="font-semibold text-fg">{name}</span>
                  )}
                  {ex.notes && <span className="mt-0.5 block text-sm text-muted">{ex.notes}</span>}
                </span>
                <span className="tabular shrink-0 text-sm text-muted">
                  {ex.sets} × {ex.reps}
                </span>
              </li>
            )
          })}
        </ol>
      )}
    </Panel>
  )
}

function OpenWorkoutPanel({ workout, onResume }: { workout: OpenWorkout; onResume?: () => void }) {
  const queryClient = useQueryClient()
  const confirm = useConfirm()

  const close = useMutation({
    mutationFn: async (action: 'done' | 'discard') => {
      let body: Record<string, unknown> = { status: 'abandoned' }
      if (action === 'done' && workout.lastSetAt) {
        const minutes = Math.round((Date.parse(workout.lastSetAt) - Date.parse(workout.startedAt)) / 60000)
        body = { duration: Math.min(1440, Math.max(1, minutes)), completedAt: workout.lastSetAt }
      }
      const res = await csrfFetch(`/api/workouts/sessions/${workout.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error('Request failed')
      return action
    },
    onSuccess: (action) => {
      toast.success(action === 'done' ? 'Workout counted.' : 'Workout discarded.')
      queryClient.invalidateQueries({ queryKey: ['today'] })
    },
    onError: () => toast.error('That did not work. Try again.'),
  })

  const discard = async () => {
    const ok = await confirm({
      title: 'Discard this workout?',
      body: 'It will not count toward your streak. Sets already saved stay in your history.',
      confirmLabel: 'Discard workout',
      danger: true,
    })
    if (ok) close.mutate('discard')
  }

  return (
    <Panel title="You have an unfinished workout">
      <p className="text-fg">
        {workout.dayName}, started{' '}
        <LocalTime iso={workout.startedAt} options={{ weekday: 'long', hour: 'numeric', minute: '2-digit' }} fallback="earlier" />
        .{' '}
        {workout.setsLogged > 0
          ? `${workout.setsLogged} ${workout.setsLogged === 1 ? 'set' : 'sets'} logged.`
          : 'No sets logged.'}
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        {onResume && <Button onClick={onResume}>Carry on</Button>}
        {workout.setsLogged > 0 && (
          <Button
            variant="secondary"
            loading={close.isPending && close.variables === 'done'}
            onClick={() => close.mutate('done')}
          >
            Count it as done
          </Button>
        )}
        <Button variant="quiet" loading={close.isPending && close.variables === 'discard'} onClick={discard}>
          Discard it
        </Button>
      </div>
      {workout.setsLogged > 0 && (
        <p className="mt-3 text-sm text-muted">Counted as finished when you logged the last set.</p>
      )}
    </Panel>
  )
}
