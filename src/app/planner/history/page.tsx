'use client'

import Link from 'next/link'
import { useSession } from '@/hooks/useSession'
import { Markdown } from '@/components/Markdown'
import PlanHistoryComponent from '@/components/PlanHistoryComponent'

export default function PlanHistoryPage() {
  const { user, isLoading } = useSession({ required: true })

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-action-fill mx-auto mb-4"></div>
          <p className="text-muted">Loading...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen py-8">
      <div className="max-w-6xl mx-auto px-4">
        {/* Header */}
        <div className="mb-8">
          <Link href="/planner/unified" className="text-action hover:text-action font-semibold mb-4 inline-block">
            ← Back to Planner
          </Link>
          <h1 className="text-4xl font-bold text-fg mb-2">Plan History</h1>
          <p className="text-muted">View, save, and manage your workout plans</p>
        </div>

        {/* Plan History Component */}
        <PlanHistoryComponent />
      </div>
    </div>
  )
}
