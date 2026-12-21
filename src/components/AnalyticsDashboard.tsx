'use client'

import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js'
import { Line, Bar } from 'react-chartjs-2'
import toast from 'react-hot-toast'
import {
  useMeasurements,
  useMonthlySummary,
  usePersonalRecords,
  useStreak,
  useStrengthTrend,
  useUpdateMeasurements,
  useVolume,
  useWorkoutHistory,
} from '@/lib/hooks/useAnalytics'
import { useChartTheme } from '@/lib/hooks/useChartTheme'
import { Button, ButtonLink, EmptyState, ErrorState, Field, Panel, Skeleton, StatusPill, TextInput } from '@/components/ui'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Tooltip, Legend, Filler)

type QueryLike = { isPending: boolean; isError: boolean; isFetching: boolean; refetch: () => unknown }

/** Loading and failure for one panel, so a broken endpoint never blanks the page (UX-07). */
function PanelBody({ query, height = 'h-40', what, children }: { query: QueryLike; height?: string; what: string; children: () => ReactNode }) {
  if (query.isPending) return <Skeleton className={`${height} w-full`} />
  if (query.isError)
    return (
      <ErrorState title={`${what} did not load`} onRetry={() => query.refetch()} retrying={query.isFetching}>
        The rest of the page is unaffected.
      </ErrorState>
    )
  return <>{children()}</>
}

function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="rounded-panel bg-surface p-5">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="tabular mt-1 font-display text-metric text-fg">{value}</dd>
      {note && <dd className="text-sm text-muted">{note}</dd>}
    </div>
  )
}

export default function AnalyticsDashboard() {
  const chart = useChartTheme()
  const streak = useStreak()
  const history = useWorkoutHistory()
  const measurements = useMeasurements()
  const prs = usePersonalRecords()
  const volume = useVolume()
  const monthly = useMonthlySummary()
  const topPr = prs.data?.[0]
  const trend = useStrengthTrend(topPr?.exerciseId)

  const weeklyData = useMemo(() => {
    const weeks = streak.data?.weeklyData ?? []
    return {
      labels: weeks.map((w) => `Week ${w.week}`),
      datasets: [
        {
          label: 'Workouts',
          data: weeks.map((w) => w.workouts),
          backgroundColor: chart.alpha(chart.primary, 0.85),
          borderRadius: 4,
        },
      ],
    }
  }, [streak.data, chart])

  const volumeData = useMemo(() => {
    const v = volume.data
    if (!v?.weeks?.length || !Array.isArray(v.data) || v.data.length === 0) return null
    const top = v.data
      .map((d) => ({ ...d, total: (d.weeklyVolume ?? []).reduce((a, b) => a + b, 0) }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6)
    return {
      labels: v.weeks,
      datasets: top.map((d, idx) => ({
        label: d.muscle,
        data: d.weeklyVolume,
        backgroundColor: chart.series[idx % chart.series.length],
        stack: 'volume',
      })),
    }
  }, [volume.data, chart])

  const trendData = useMemo(() => {
    if (!trend.data?.length) return null
    return {
      labels: trend.data.map((p) => p.date),
      datasets: [
        {
          label: 'Estimated 1RM (kg)',
          data: trend.data.map((p) => p.e1rm),
          borderColor: chart.secondary,
          backgroundColor: chart.alpha(chart.secondary, 0.15),
          borderWidth: 2,
          fill: true,
          tension: 0.3,
        },
      ],
    }
  }, [trend.data, chart])

  const weightData = useMemo(() => {
    const m = measurements.data
    if (!m?.history || m.history.length < 2) return null
    return {
      labels: m.history.map((p) => p.date),
      datasets: [
        {
          label: 'Weight (kg)',
          data: m.history.map((p) => p.weight),
          borderColor: chart.secondary,
          backgroundColor: chart.alpha(chart.secondary, 0.12),
          borderWidth: 2,
          fill: true,
          tension: 0.3,
          pointRadius: 1,
        },
        ...(Array.isArray(m.smoothed)
          ? [
              {
                label: '7-day average',
                data: m.smoothed.map((p) => p.weight),
                borderColor: chart.primary,
                backgroundColor: 'transparent',
                borderWidth: 2,
                fill: false,
                tension: 0.3,
                pointRadius: 0,
              },
            ]
          : []),
      ],
    }
  }, [measurements.data, chart])

  const scales = { x: chart.scale, y: { ...chart.scale, beginAtZero: true } }

  return (
    <div className="space-y-6">
      {streak.isError ? (
        <ErrorState title="Your streak did not load" onRetry={() => streak.refetch()} retrying={streak.isFetching} />
      ) : (
        <dl className="grid gap-4 sm:grid-cols-3">
          <Stat label="Current streak" value={streak.isPending ? '–' : streak.data.currentStreak} note="days in a row" />
          <Stat label="Best streak" value={streak.isPending ? '–' : streak.data.maxStreak} note="days" />
          <Stat label="Finished workouts" value={streak.isPending ? '–' : streak.data.totalWorkouts} note="all time" />
        </dl>
      )}

      <Panel title="This month against last month">
        <PanelBody query={monthly} what="The monthly comparison">
          {() => <MonthlyComparison summary={monthly.data!} />}
        </PanelBody>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Workouts per week">
          <PanelBody query={streak} what="Weekly activity" height="h-64">
            {() =>
              weeklyData.labels.length === 0 ? (
                <p className="text-muted">Your weeks appear here after your first finished workout.</p>
              ) : (
                <div className="h-64">
                  <Bar
                    role="img"
                    aria-label={`Bar chart of finished workouts per week. Most recent week: ${weeklyData.datasets[0].data.at(-1) ?? 0}.`}
                    data={weeklyData}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      plugins: { legend: { display: false } },
                      scales: { x: chart.scale, y: { ...chart.scale, beginAtZero: true, suggestedMax: 7, ticks: { ...chart.scale.ticks, stepSize: 1 } } },
                    }}
                  />
                </div>
              )
            }
          </PanelBody>
        </Panel>

        <Panel title="Weekly volume by muscle">
          <PanelBody query={volume} what="Training volume" height="h-64">
            {() =>
              !volumeData ? (
                <p className="text-muted">Shows up once you log sets with weight and reps.</p>
              ) : (
                <div className="h-64">
                  <Bar
                    role="img"
                    aria-label={`Stacked bar chart of weekly training volume for ${volumeData.datasets.map((d) => d.label).join(', ')}.`}
                    data={volumeData}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      plugins: { legend: { position: 'bottom', ...chart.legend } },
                      scales: { x: { ...chart.scale, stacked: true }, y: { ...chart.scale, stacked: true, beginAtZero: true } },
                    }}
                  />
                </div>
              )
            }
          </PanelBody>
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Personal records" description="Estimated one-rep max from your best set.">
          <PanelBody query={prs} what="Personal records">
            {() =>
              prs.data!.length === 0 ? (
                <p className="text-muted">Log sets with weight and reps to start tracking records.</p>
              ) : (
                <ul className="divide-y">
                  {prs.data!.slice(0, 8).map((pr) => (
                    <li key={`${pr.exerciseId}-${pr.achievedAt}`} className="flex items-baseline justify-between gap-4 py-3">
                      <span className="min-w-0">
                        <span className="block font-semibold text-fg">{pr.exerciseName}</span>
                        <span className="tabular block text-sm text-muted">
                          {pr.weight} kg × {pr.reps}, {new Date(pr.achievedAt).toLocaleDateString()}
                        </span>
                      </span>
                      <span className="tabular shrink-0 font-display text-lg font-bold text-fg">{pr.e1rm} kg</span>
                    </li>
                  ))}
                </ul>
              )
            }
          </PanelBody>
        </Panel>

        <Panel title="Strength trend" description={topPr ? `${topPr.exerciseName}, last 180 days.` : undefined}>
          <PanelBody query={topPr ? trend : prs} what="The strength trend" height="h-64">
            {() =>
              !trendData ? (
                <p className="text-muted">Appears once your top exercise has a few logged sets.</p>
              ) : (
                <div className="h-64">
                  <Line
                    role="img"
                    aria-label={`Line chart of estimated one-rep max for ${topPr?.exerciseName}, from ${trend.data!.at(0)?.e1rm} kg to ${trend.data!.at(-1)?.e1rm} kg.`}
                    data={trendData}
                    options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales }}
                  />
                </div>
              )
            }
          </PanelBody>
        </Panel>
      </div>

      <Panel title="Body measurements">
        <PanelBody query={measurements} what="Measurements">
          {() => (
            <>
              <Measurements />
              {weightData && (
                <div className="mt-6">
                  <h3 className="font-display text-base font-bold text-fg">Weight, last 180 days</h3>
                  <div className="mt-3 h-64">
                    <Line
                      role="img"
                      aria-label={`Line chart of body weight, from ${measurements.data!.history.at(0)?.weight} kg to ${measurements.data!.history.at(-1)?.weight} kg.`}
                      data={weightData}
                      options={{
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: { legend: { position: 'bottom', ...chart.legend } },
                        scales: { x: chart.scale, y: { ...chart.scale, beginAtZero: false } },
                      }}
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </PanelBody>
      </Panel>

      <Panel title="Recent workouts">
        <PanelBody query={history} what="Your workout history">
          {() =>
            history.data!.length === 0 ? (
              <EmptyState title="No finished workouts yet" action={<ButtonLink href="/today">Go to Today</ButtonLink>}>
                Finished workouts are listed here with their length and exercises.
              </EmptyState>
            ) : (
              <ul className="divide-y">
                {history.data!.slice(0, 10).map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-4 py-3">
                    <span className="min-w-0">
                      <span className="block font-semibold text-fg">{s.dayName}</span>
                      <span className="tabular block text-sm text-muted">
                        {new Date(s.completedAt).toLocaleDateString()}, {s.duration} min, {s.exerciseCount}{' '}
                        {s.exerciseCount === 1 ? 'exercise' : 'exercises'}
                      </span>
                    </span>
                    {s.difficulty && (
                      <StatusPill tone={s.difficulty === 'easy' ? 'success' : s.difficulty === 'moderate' ? 'caution' : 'danger'}>
                        <span className="capitalize">{s.difficulty}</span>
                      </StatusPill>
                    )}
                  </li>
                ))}
              </ul>
            )
          }
        </PanelBody>
      </Panel>
    </div>
  )
}

function MonthlyComparison({ summary }: { summary: Record<string, any> }) {
  const days = summary.periodDays || 30
  const rows = [
    { key: 'workouts', label: 'Workouts', unit: '' },
    { key: 'volume', label: 'Training volume', unit: ' kg-reps' },
    { key: 'avgDurationMins', label: 'Average length', unit: ' min' },
  ].filter((r) => summary[r.key])
  if (rows.length === 0) return <p className="text-muted">Nothing to compare yet.</p>
  return (
    <>
      <p className="-mt-2 mb-4 text-sm text-muted">
        Last {days} days compared with the {days} before.
      </p>
      <dl className="grid gap-3 sm:grid-cols-3">
        {rows.map((r) => {
          const row = summary[r.key]
          const delta = typeof row.delta === 'number' ? row.delta : 0
          const sign = delta > 0 ? '+' : ''
          return (
            <div key={r.key} className="rounded-control bg-raised p-4">
              <dt className="text-sm text-muted">{r.label}</dt>
              <dd className="tabular mt-1 font-display text-xl font-bold text-fg">
                {row.current}
                {r.unit}
              </dd>
              <dd className="tabular text-sm text-muted">
                {delta === 0 ? 'No change' : `${sign}${delta}${r.unit}`}
                {row.pct !== null && row.pct !== undefined && delta !== 0 ? ` (${sign}${row.pct}%)` : ''}, before {row.previous}
                {r.unit}
              </dd>
            </div>
          )
        })}
      </dl>
    </>
  )
}

function Measurements() {
  const { data } = useMeasurements()
  const update = useUpdateMeasurements()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({ weight: '', height: '', targetWeight: '' })
  const current = data?.current ?? {}

  const open = () => {
    // Start from the saved values (the old form opened with zeros).
    setDraft({
      weight: current.weight ? String(current.weight) : '',
      height: current.height ? String(current.height) : '',
      targetWeight: current.targetWeight ? String(current.targetWeight) : '',
    })
    setEditing(true)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const num = (v: string) => (v.trim() === '' ? undefined : Number(v))
    update.mutate(
      { weight: num(draft.weight), height: num(draft.height), targetWeight: num(draft.targetWeight) },
      {
        onSuccess: () => {
          toast.success('Measurements saved.')
          setEditing(false)
        },
        onError: () => toast.error('Measurements could not be saved.'),
      }
    )
  }

  const progress = Number(data?.weightProgress?.progress)

  if (editing) {
    return (
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Weight">
            <TextInput type="number" step={0.1} min={0} unit="kg" value={draft.weight} onChange={(e) => setDraft({ ...draft, weight: e.target.value })} />
          </Field>
          <Field label="Height">
            <TextInput type="number" min={0} unit="cm" value={draft.height} onChange={(e) => setDraft({ ...draft, height: e.target.value })} />
          </Field>
          <Field label="Target weight">
            <TextInput type="number" step={0.1} min={0} unit="kg" value={draft.targetWeight} onChange={(e) => setDraft({ ...draft, targetWeight: e.target.value })} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" loading={update.isPending}>
            Save measurements
          </Button>
          <Button type="button" variant="quiet" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </div>
      </form>
    )
  }

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          ['Weight', current.weight, 'kg'],
          ['Height', current.height, 'cm'],
          ['Target weight', current.targetWeight, 'kg'],
          ['BMI', data?.bmi, ''],
        ].map(([label, value, unit]) => (
          <div key={label as string}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="tabular font-display text-xl font-bold text-fg">
              {value ? `${value}${unit ? ` ${unit}` : ''}` : 'Not set'}
            </dd>
          </div>
        ))}
      </dl>
      {Number.isFinite(progress) && (
        <div>
          <p className="tabular text-sm text-fg">{Math.round(progress)}% of the way to your target weight</p>
          <div
            role="progressbar"
            aria-label="Progress to target weight"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.max(0, Math.min(100, Math.round(progress)))}
            className="mt-2 h-2 overflow-hidden rounded-full bg-raised"
          >
            <div className="h-full rounded-full bg-success" style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} />
          </div>
        </div>
      )}
      <Button variant="secondary" onClick={open}>
        Update measurements
      </Button>
    </div>
  )
}
