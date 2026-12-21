'use client'

import { useEffect, useMemo, useState } from 'react'
import { csrfFetch } from '@/lib/csrf-client'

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
  } | null
  performanceData?: {
    averageRPE: number
    averageEnergy: number
    completionRate: number
    missedWorkouts: number
  } | null
}

export default function WeeklyCheckinCard() {
  const [feltStrongerOrLighter, setFeltStrongerOrLighter] = useState(true)
  const [planEasyToFollow, setPlanEasyToFollow] = useState(4)
  const [hadPainOrDiscomfort, setHadPainOrDiscomfort] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [resultMessage, setResultMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [history, setHistory] = useState<WeeklyCheckinRow[]>([])
  const [loadingHistory, setLoadingHistory] = useState(true)

  const weekLabel = useMemo(() => {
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
  }, [])

  const loadHistory = async () => {
    setLoadingHistory(true)
    try {
      const res = await fetch('/api/feedback/weekly-checkin/history?limit=12', {
        credentials: 'include',
      })
      const json = await res.json().catch(() => null)
      if (res.ok && json?.success && Array.isArray(json?.data)) {
        setHistory(json.data)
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
      await loadHistory()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to submit check-in')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="mb-10 rounded-xl border border-line bg-surface backdrop-blur p-6 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-fg">Weekly Check-in</h2>
          <p className="text-sm text-muted">Week of {weekLabel}</p>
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

