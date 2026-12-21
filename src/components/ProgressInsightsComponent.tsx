'use client'

import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { csrfFetch } from '@/lib/csrf-client'
import { Button, ButtonLink, EmptyState, ErrorState, Field, Notice, Select, Skeleton } from '@/components/ui'

interface WorkoutStat {
  totalWorkouts: number
  avgDuration: number
  avgEnergyLevel: number
  exercisesTracked: number
  topExercises: string[]
}

type StructuredInsights = {
  summary?: string
  strengths?: string[]
  improvements?: string[]
  recommendations?: string[]
  trends?: string[]
  plateauRisks?: string[]
}

type InsightsResponse = {
  insights: StructuredInsights | string | null
  needsMoreWorkouts?: boolean
  aiUnavailable?: boolean
  stats: WorkoutStat
  period: { weeks: number; from: string; to: string }
}

type Plateau = {
  exerciseName: string
  sessionsAnalyzed: number
  streak: number
  lastMaxWeight: number
  lastAvgReps: number
  trend: 'flat' | 'decline' | 'improving'
  recommendation: string
}

const SECTIONS: Array<[keyof StructuredInsights, string]> = [
  ['strengths', 'Going well'],
  ['improvements', 'To work on'],
  ['recommendations', 'Suggestions'],
  ['trends', 'Trends'],
  ['plateauRisks', 'Possible plateaus'],
]

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { credentials: 'include' })
  if (!response.ok) throw new Error('Request failed')
  return response.json()
}

/** Premium weekly insights: AI summary of the period, plus the plateau check, loaded independently. */
export default function ProgressInsightsComponent(_props: { userId: string }) {
  const [weeks, setWeeks] = useState(4)

  const insightsQuery = useQuery({
    queryKey: ['ai-insights', weeks],
    queryFn: () => getJson<InsightsResponse>(`/api/analytics/ai-insights?weeks=${weeks}`),
    retry: 1,
  })
  const plateauQuery = useQuery({
    queryKey: ['plateaus', weeks],
    queryFn: () => getJson<{ plateaus?: Plateau[] }>(`/api/analytics/plateau?weeks=${weeks}`),
    retry: 1,
  })

  const email = useMutation({
    mutationFn: async () => {
      const response = await csrfFetch('/api/analytics/email-insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weeksBack: weeks }),
      })
      if (!response.ok) throw new Error('Request failed')
    },
    onSuccess: () => toast.success('Summary sent to your email.'),
    onError: () => toast.error('The summary could not be sent. Try again later.'),
  })

  const data = insightsQuery.data
  const hasWorkouts = (data?.stats.totalWorkouts ?? 0) > 0

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <Field label="Period" className="sm:w-56">
          <Select value={weeks} onChange={(event) => setWeeks(Number(event.target.value))}>
            <option value={2}>Last 2 weeks</option>
            <option value={4}>Last 4 weeks</option>
            <option value={8}>Last 8 weeks</option>
            <option value={12}>Last 12 weeks</option>
          </Select>
        </Field>
        {hasWorkouts && (
          <Button variant="secondary" loading={email.isPending} onClick={() => email.mutate()}>
            Email me this summary
          </Button>
        )}
      </div>

      {insightsQuery.isPending ? (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : insightsQuery.isError || !data ? (
        <ErrorState onRetry={() => insightsQuery.refetch()} retrying={insightsQuery.isFetching}>
          Your insights could not be loaded.
        </ErrorState>
      ) : !hasWorkouts || data.needsMoreWorkouts ? (
        <EmptyState title="No finished workouts in this period" action={<ButtonLink href="/workouts" variant="secondary">Log a workout</ButtonLink>}>
          Insights look at the workouts you finish. Log one, or choose a longer period.
        </EmptyState>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Workouts" value={data.stats.totalWorkouts} />
            <Stat label="Average length" value={`${Math.round(data.stats.avgDuration)} min`} />
            <Stat label="Exercises" value={data.stats.exercisesTracked} />
            <Stat label="Most done" value={data.stats.topExercises[0] ?? 'None'} />
          </dl>

          {data.aiUnavailable ? (
            <Notice tone="caution" title="The AI summary is not available right now">
              Your numbers above are up to date. Try the summary again later.
            </Notice>
          ) : (
            <InsightsText insights={data.insights} />
          )}
        </>
      )}

      {plateauQuery.isError ? (
        <ErrorState title="The plateau check did not load" onRetry={() => plateauQuery.refetch()} retrying={plateauQuery.isFetching} />
      ) : (
        (plateauQuery.data?.plateaus?.length ?? 0) > 0 && (
          <section>
            <h3 className="font-display text-base font-bold text-fg">Lifts that have stalled</h3>
            <ul className="mt-2 space-y-2">
              {plateauQuery.data!.plateaus!.slice(0, 5).map((p) => (
                <li key={p.exerciseName} className="rounded-control border border-line p-3">
                  <p className="font-semibold text-fg">{p.exerciseName}</p>
                  <p className="tabular mt-1 text-sm text-muted">
                    Last best {p.lastMaxWeight} kg for about {p.lastAvgReps} reps, over {p.sessionsAnalyzed} sessions.
                  </p>
                  <p className="mt-2 text-sm text-fg">{p.recommendation}</p>
                </li>
              ))}
            </ul>
          </section>
        )
      )}
    </div>
  )
}

function InsightsText({ insights }: { insights: InsightsResponse['insights'] }) {
  if (!insights) return null
  if (typeof insights === 'string') {
    return (
      <div className="max-w-reading space-y-2 text-fg">
        {insights
          .split('\n')
          .filter((line) => line.trim())
          .map((line, idx) => (
            <p key={idx}>{line.replace(/^[#*\-•\s]+/, '').replace(/\*\*/g, '')}</p>
          ))}
      </div>
    )
  }
  return (
    <div className="space-y-4">
      {insights.summary && <p className="max-w-reading text-fg">{insights.summary}</p>}
      {SECTIONS.map(([key, title]) => {
        const items = insights[key]
        if (!Array.isArray(items) || items.length === 0) return null
        return (
          <section key={key}>
            <h3 className="font-display text-base font-bold text-fg">{title}</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-fg marker:text-muted">
              {items.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </section>
        )
      })}
      <p className="text-sm text-muted">Written by AI from your logged workouts. It is not medical advice.</p>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="min-w-0 rounded-control bg-raised p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="tabular mt-1 truncate font-display text-xl font-bold text-fg">{value}</dd>
    </div>
  )
}
