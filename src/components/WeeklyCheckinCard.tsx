'use client'

import { useEffect, useMemo, useState } from 'react'
import { csrfFetch } from '@/lib/csrf-client'
import { useIsClient } from '@/components/ui/LocalTime'

type WeeklyCheckinRow = {
  id: string
  weekStart: string | null
  feltStrongerOrLighter: boolean
  planEasyToFollow: number
  hadPainOrDiscomfort: boolean
  adjustments?: {
    shouldDeload: boolean
    volumeChange: number
    intensityChange: string
    reason: string
    careAdvice?: string
    status?: 'info' | 'proposed' | 'accepted' | 'dismissed'
    preview?: { workouts: number; changes: PlanChange[] }
  } | null
}

type PlanChange = { dayName: string; exerciseName: string; setsFrom: number; setsTo: number }
type Pending = { checkinId: string; changes: PlanChange[]; workouts: number }

const STATUS_LABEL: Record<string, string> = {
  proposed: 'Suggestion waiting',
  accepted: 'Applied to plan',
  dismissed: 'Plan kept',
}

export default function WeeklyCheckinCard() {
  const [feltStrongerOrLighter, setFeltStrongerOrLighter] = useState(true)
  const [planEasyToFollow, setPlanEasyToFollow] = useState(4)
  const [hadPainOrDiscomfort, setHadPainOrDiscomfort] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [resultMessage, setResultMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [careAdvice, setCareAdvice] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [deciding, setDeciding] = useState(false)

  const [history, setHistory] = useState<WeeklyCheckinRow[]>([])
  const [loadingHistory, setLoadingHistory] = useState(true)

  // The week and its dates are the person's own, so they wait for the browser (see LocalTime).
  const isClient = useIsClient()
  const weekLabel = useMemo(() => {
    if (!isClient) return ''
    const d = new Date()
    // Display current week range (Mon-Sun)
    const day = d.getDay() // local
    const diffToMon = (day + 6) % 7
    const mon = new Date(d)
    mon.setDate(d.getDate() - diffToMon)
    mon.setHours(0, 0, 0, 0)
    const sun = new Date(mon)
    sun.setDate(mon.getDate() + 6)
    return `${mon.toLocaleDateString()} – ${sun.toLocaleDateString()}`
  }, [isClient])

  const loadHistory = async () => {
    setLoadingHistory(true)
    try {
      const res = await fetch('/api/feedback/weekly-checkin/history?limit=12', {
        credentials: 'include',
      })
      const json = await res.json().catch(() => null)
      if (res.ok && json?.success && Array.isArray(json?.data)) {
        setHistory(json.data)
        // A suggestion from this week still waiting for a decision can be acted on after a reload.
        const latest = json.data[0] as WeeklyCheckinRow | undefined
        const waiting = latest?.adjustments?.status === 'proposed' ? latest.adjustments.preview : undefined
        const thisWeek = latest?.weekStart && Date.now() - new Date(latest.weekStart).getTime() < 7 * 86_400_000
        setPending((current) => current ?? (latest && waiting && thisWeek ? { checkinId: latest.id, ...waiting } : null))
      }
    } finally {
      setLoadingHistory(false)
    }
  }

  useEffect(() => {
    loadHistory()
  }, [])

  const submit = async () => {
    setSubmitting(true)
    setResultMessage(null)
    setError(null)
    setCareAdvice(null)
    setPending(null)
    try {
      const res = await csrfFetch('/api/feedback/weekly-checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          feltStrongerOrLighter,
          planEasyToFollow,
          hadPainOrDiscomfort,
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Failed to submit check-in')
      setResultMessage(typeof json?.message === 'string' ? json.message : 'Check-in saved.')
      setCareAdvice(typeof json?.careAdvice === 'string' ? json.careAdvice : null)
      setPending(json?.proposal && json?.checkinId ? { checkinId: json.checkinId, ...json.proposal } : null)
      await loadHistory()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to submit check-in')
    } finally {
      setSubmitting(false)
    }
  }

  const decide = async (decision: 'accept' | 'dismiss') => {
    if (!pending) return
    setDeciding(true)
    setError(null)
    try {
      const res = await csrfFetch(`/api/feedback/weekly-checkin/${pending.checkinId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not save your decision')
      setResultMessage(typeof json?.message === 'string' ? json.message : 'Saved.')
      setPending(null)
      await loadHistory()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your decision')
    } finally {
      setDeciding(false)
    }
  }

  return (
    <section className="mb-10 rounded-xl border border-line bg-surface backdrop-blur p-6 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-fg">Weekly Check-in</h2>
          <p className="text-sm text-muted">{isClient ? `Week of ${weekLabel}` : 'This week'}</p>
        </div>
        <button
          onClick={submit}
          disabled={submitting}
          className="inline-flex items-center justify-center rounded-lg bg-action-fill px-4 py-2 text-on-action font-semibold hover:bg-action-fill/90 disabled:opacity-60"
        >
          {submitting ? 'Submitting…' : 'Save check-in'}
        </button>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-line p-4">
          <p className="text-sm font-semibold text-fg">Felt stronger / lighter?</p>
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => setFeltStrongerOrLighter(true)}
              aria-pressed={feltStrongerOrLighter === true}
              className={`flex-1 rounded-md px-3 py-2 text-sm font-semibold border ${
                feltStrongerOrLighter
                  ? 'bg-success/20 text-fg border-success/50'
                  : 'bg-surface text-fg border-line '
              }`}
            >
              Yes
            </button>
            <button
              onClick={() => setFeltStrongerOrLighter(false)}
              aria-pressed={feltStrongerOrLighter === false}
              className={`flex-1 rounded-md px-3 py-2 text-sm font-semibold border ${
                !feltStrongerOrLighter
                  ? 'bg-caution/20 text-fg border-caution/50'
                  : 'bg-surface text-fg border-line '
              }`}
            >
              No
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-line p-4">
          <label htmlFor="checkin-plan-ease" className="text-sm font-semibold text-fg">Plan easy to follow (1–5)</label>
          <div className="mt-3 flex items-center gap-3">
            <input
              id="checkin-plan-ease"
              aria-describedby="checkin-plan-ease-hint"
              type="range"
              min={1}
              max={5}
              step={1}
              value={planEasyToFollow}
              onChange={(e) => setPlanEasyToFollow(Number(e.target.value))}
              className="w-full"
            />
            <span className="w-8 text-center text-sm font-bold text-fg">{planEasyToFollow}</span>
          </div>
          <p id="checkin-plan-ease-hint" className="mt-2 text-xs text-muted">1 = hard, 5 = very easy</p>
        </div>

        <div className="rounded-lg border border-line p-4">
          <p className="text-sm font-semibold text-fg">Pain or discomfort?</p>
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => setHadPainOrDiscomfort(true)}
              aria-pressed={hadPainOrDiscomfort === true}
              className={`flex-1 rounded-md px-3 py-2 text-sm font-semibold border ${
                hadPainOrDiscomfort
                  ? 'bg-danger-fill text-on-danger border-danger/50'
                  : 'bg-surface text-fg border-line '
              }`}
            >
              Yes
            </button>
            <button
              onClick={() => setHadPainOrDiscomfort(false)}
              aria-pressed={hadPainOrDiscomfort === false}
              className={`flex-1 rounded-md px-3 py-2 text-sm font-semibold border ${
                !hadPainOrDiscomfort
                  ? 'bg-success/20 text-fg border-success/50'
                  : 'bg-surface text-fg border-line '
              }`}
            >
              No
            </button>
          </div>
        </div>
      </div>

      {(resultMessage || error) && (
        <div
          className={`mt-5 rounded-lg border px-4 py-3 text-sm ${
            error
              ? 'border-danger/50 bg-danger/10 text-danger '
              : 'border-success/50 bg-success/10 text-success '
          }`}
        >
          {error || resultMessage}
        </div>
      )}

      {careAdvice && (
        <p role="note" className="mt-3 rounded-lg border border-caution/50 bg-caution/10 px-4 py-3 text-sm text-fg">
          {careAdvice}
        </p>
      )}

      {pending && (
        <div className="mt-4 rounded-lg border border-line p-4" aria-labelledby="checkin-proposal-title">
          <h3 id="checkin-proposal-title" className="text-sm font-bold text-fg">
            What would change in your next {pending.workouts} workouts
          </h3>
          {pending.changes.length > 0 ? (
            <ul className="mt-2 space-y-1 text-sm text-fg">
              {pending.changes.map((c, i) => (
                <li key={i}>
                  {c.dayName}: {c.exerciseName}, {c.setsFrom} → {c.setsTo} sets
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">The same sets, with a note on each exercise to leave 2–3 reps in reserve.</p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              onClick={() => decide('accept')}
              disabled={deciding}
              className="rounded-lg bg-action-fill px-4 py-2 text-sm font-semibold text-on-action hover:bg-action-fill/90 disabled:opacity-60"
            >
              Apply to my plan
            </button>
            <button
              onClick={() => decide('dismiss')}
              disabled={deciding}
              className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-fg disabled:opacity-60"
            >
              Keep my plan
            </button>
          </div>
        </div>
      )}

      <div className="mt-6">
        <h3 className="text-sm font-bold text-fg mb-2">History</h3>
        {loadingHistory ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : history.length === 0 ? (
          <p className="text-sm text-muted">No check-ins yet.</p>
        ) : (
          <div className="space-y-2">
            {history.slice(0, 6).map((row) => (
              <div
                key={row.id}
                className="rounded-lg border border-line bg-surface p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-muted">
                    {row.weekStart ? new Date(row.weekStart).toLocaleDateString() : 'Week'}
                  </p>
                  <p className="text-xs text-muted">
                    Easy: {row.planEasyToFollow}/5 • Pain: {row.hadPainOrDiscomfort ? 'Yes' : 'No'}
                    {row.adjustments?.status && STATUS_LABEL[row.adjustments.status]
                      ? ` • ${STATUS_LABEL[row.adjustments.status]}`
                      : ''}
                  </p>
                </div>
                {row.adjustments?.reason && (
                  <p className="mt-1 text-sm text-fg">{row.adjustments.reason}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

