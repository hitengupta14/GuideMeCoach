'use client'

import toast from 'react-hot-toast'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, ClipboardList } from 'lucide-react'
import { csrfFetch } from '@/lib/csrf-client'
import { useConfirm } from '@/components/ui'

type PlanSummary = {
  id: string
  name: string
  description: string | null
  durationWeeks: number | null
  isActive: boolean | null
  createdAt: string
  updatedAt: string
}

export default function PlanHistoryComponent() {
  const confirm = useConfirm()
  const [plans, setPlans] = useState<PlanSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null)

  const fetchPlans = async () => {
    try {
      setLoading(true)
      setError(null)

      const res = await fetch('/api/planner/plans', { credentials: 'include' })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || 'Failed to load plans')

      setPlans(Array.isArray(data?.plans) ? data.plans : [])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load plans')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchPlans()
  }, [])

  const activePlan = useMemo(() => plans.find((p) => p.isActive), [plans])
  const inactivePlans = useMemo(() => plans.filter((p) => !p.isActive), [plans])

  const activatePlan = async (planId: string) => {
    try {
      setBusyPlanId(planId)
      const res = await csrfFetch(`/api/planner/plans/${planId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: true }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || 'Failed to activate plan')
      await fetchPlans()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to activate plan')
    } finally {
      setBusyPlanId(null)
    }
  }

  const deletePlan = async (planId: string) => {
    const ok = await confirm({ title: 'Delete this plan?', body: 'Workouts you logged from it stay in your history.', confirmLabel: 'Delete plan', danger: true })
    if (!ok) return
    try {
      setBusyPlanId(planId)
      const res = await csrfFetch(`/api/planner/plans/${planId}`, {
        method: 'DELETE',
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || 'Failed to delete plan')
      await fetchPlans()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to delete plan')
    } finally {
      setBusyPlanId(null)
    }
  }

  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    return date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-action-fill"></div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="bg-danger/10 border border-danger/50 rounded-lg p-6">
        <p className="text-danger font-semibold">Failed to load plans</p>
        <p className="text-danger text-sm mt-1">{error}</p>
        <button
          onClick={fetchPlans}
          className="mt-4 px-4 py-2 bg-danger-fill text-on-danger rounded hover:bg-danger-fill/90"
        >
          Retry
        </button>
      </div>
    )
  }

  if (plans.length === 0) {
    return (
      <div className="bg-raised rounded-lg p-8 text-center">
        <p className="text-muted text-lg">No plans yet</p>
        <p className="text-muted">Generate or create a plan to get started.</p>
        <Link
          href="/planner/unified"
          className="inline-block mt-4 px-6 py-2 bg-action-fill text-on-action rounded-lg hover:bg-action-fill/90"
        >
          Go to Planner
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      {/* Active Plan */}
      {activePlan && (
        <div className="bg-surface rounded-lg shadow-lg p-6">
          <h2 className="text-2xl font-bold text-fg mb-4 flex items-center gap-2">
            <CheckCircle2 className="w-6 h-6 text-success" aria-hidden="true" />
            Active Plan
          </h2>
          <div className="bg-success/10 border-2 border-success/50 p-4 rounded-lg">
            <div className="flex justify-between items-start mb-2">
              <div className="flex-1">
                <h3 className="font-bold text-fg">{activePlan.name}</h3>
                <p className="text-sm text-muted">{activePlan.description}</p>
                <p className="text-xs text-muted mt-1">
                  {activePlan.durationWeeks || 4} weeks • Updated {formatDate(activePlan.updatedAt)}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <Link
                href={`/planner/view/${activePlan.id}`}
                className="px-3 py-1 bg-action-fill text-on-action rounded text-sm hover:bg-action-fill/90"
              >
                View
              </Link>
              <Link
                href="/today"
                className="px-3 py-1 bg-action-fill text-on-action rounded text-sm hover:bg-action-fill/90"
              >
                Today
              </Link>
              <button
                onClick={() => deletePlan(activePlan.id)}
                disabled={busyPlanId === activePlan.id}
                className="px-3 py-1 bg-danger-fill text-on-danger rounded text-sm hover:bg-danger-fill/90 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Other Plans */}
      {inactivePlans.length > 0 && (
        <div className="bg-surface rounded-lg shadow-lg p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-2xl font-bold text-fg flex items-center gap-2">
              <ClipboardList className="w-6 h-6 text-action" aria-hidden="true" />
              Plan History
            </h2>
            <button
              onClick={fetchPlans}
              className="px-4 py-2 text-sm border border-line rounded-lg hover:bg-line"
            >
              Refresh
            </button>
          </div>

          <div className="space-y-3">
            {inactivePlans.map((plan) => (
              <div key={plan.id} className="bg-raised border-2 border-line p-4 rounded-lg">
                <div className="flex justify-between items-start mb-2">
                  <div className="flex-1">
                    <h3 className="font-bold text-fg">{plan.name}</h3>
                    <p className="text-sm text-muted">{plan.description}</p>
                    <p className="text-xs text-muted mt-1">
                      {plan.durationWeeks || 4} weeks • Created {formatDate(plan.createdAt)}
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Link
                    href={`/planner/view/${plan.id}`}
                    className="px-3 py-1 bg-action-fill text-on-action rounded text-sm hover:bg-action-fill/90"
                  >
                    View
                  </Link>
                  <button
                    onClick={() => activatePlan(plan.id)}
                    disabled={busyPlanId === plan.id}
                    className="px-3 py-1 bg-action-fill text-on-action rounded text-sm hover:bg-action-fill/90 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Activate
                  </button>
                  <button
                    onClick={() => deletePlan(plan.id)}
                    disabled={busyPlanId === plan.id}
                    className="px-3 py-1 bg-danger-fill text-on-danger rounded text-sm hover:bg-danger-fill/90 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
