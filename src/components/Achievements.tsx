'use client'

import { useCallback, useEffect, useState } from 'react'
import { Award, CalendarCheck, Check, Dumbbell, Flag, Medal, RotateCcw, Star, TrendingUp, Trophy, Weight, type LucideIcon } from 'lucide-react'

interface Achievement {
  id: string
  slug: string
  name: string
  description: string
  icon: string
  target: number
  value: number
  progress: number
  isEarned: boolean
  earnedAt: string | null
}

const ICONS: Record<string, LucideIcon> = {
  flag: Flag,
  dumbbell: Dumbbell,
  medal: Medal,
  calendar: CalendarCheck,
  trend: TrendingUp,
  star: Star,
  trophy: Trophy,
  weight: Weight,
  return: RotateCcw,
  check: Check,
}

/** Achievements from the one rule set (WRK-04). Opening the page also awards anything already earned. */
export default function Achievements(_props: { userId: string }) {
  const [achievements, setAchievements] = useState<Achievement[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/engagement/achievements', { credentials: 'include' })
      const json = await res.json().catch(() => null)
      if (!res.ok || !Array.isArray(json?.achievements)) throw new Error(json?.error || 'Achievements did not load')
      setAchievements(json.achievements)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Achievements did not load')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  if (loading) {
    return (
      <p className="py-8 text-center text-muted" aria-busy="true">
        Loading achievements…
      </p>
    )
  }
  if (error) {
    return (
      <div role="alert" className="rounded-lg border border-danger/50 bg-danger/10 p-4 text-sm text-fg">
        {error}.{' '}
        <button onClick={load} className="font-semibold underline">
          Try again
        </button>
      </div>
    )
  }

  const earned = achievements.filter((a) => a.isEarned)
  const locked = achievements.filter((a) => !a.isEarned).sort((a, b) => b.progress - a.progress)

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-4 text-2xl font-bold text-fg">Your achievements</h2>
        {earned.length === 0 ? (
          <p className="text-muted">Finish a workout to earn your first one.</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-4">
            {earned.map((a) => {
              const Icon = ICONS[a.icon] ?? Award
              return (
                <li key={a.id} className="rounded-lg border-2 border-caution/50 p-6 text-center">
                  <div className="mb-3 flex items-center justify-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-caution/10 text-caution">
                      <Icon className="h-6 w-6" aria-hidden="true" />
                    </div>
                  </div>
                  <h3 className="mb-2 font-bold text-fg">{a.name}</h3>
                  <p className="text-sm text-fg">{a.description}</p>
                  {a.earnedAt && <p className="mt-3 text-xs font-semibold text-success">Earned {new Date(a.earnedAt).toLocaleDateString()}</p>}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {locked.length > 0 && (
        <section>
          <h2 className="mb-4 text-2xl font-bold text-fg">Still to earn</h2>
          <ul className="grid gap-4 md:grid-cols-4">
            {locked.map((a) => {
              const Icon = ICONS[a.icon] ?? Award
              const shown = Math.min(a.value, a.target)
              return (
                <li key={a.id} className="rounded-lg border-2 border-line bg-raised p-6 text-center">
                  <div className="mb-3 flex items-center justify-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-surface text-muted">
                      <Icon className="h-6 w-6" aria-hidden="true" />
                    </div>
                  </div>
                  <h3 className="mb-2 font-bold text-fg">{a.name}</h3>
                  <p className="mb-3 text-sm text-muted">{a.description}</p>
                  <div
                    className="h-2 w-full rounded-full bg-surface"
                    role="progressbar"
                    aria-label={`${a.name} progress`}
                    aria-valuemin={0}
                    aria-valuemax={a.target}
                    aria-valuenow={shown}
                  >
                    <div className="h-2 rounded-full bg-action-fill" style={{ width: `${a.progress}%` }} />
                  </div>
                  <p className="mt-2 text-xs text-muted">
                    {Math.round(shown).toLocaleString()} of {a.target.toLocaleString()}
                  </p>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
