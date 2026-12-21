'use client'

import { useSession } from '@/hooks/useSession'
import AnalyticsDashboard from '@/components/AnalyticsDashboard'
import { PageHeader, Skeleton } from '@/components/ui'

/** Progress → Overview. Each panel loads on its own (UX-07). */
export default function ProgressPage() {
  const { user, isLoading } = useSession({ required: true })

  if (isLoading || !user) {
    return (
      <div className="mx-auto max-w-content space-y-4 px-4 py-8" aria-busy="true">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-32 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-content space-y-6 px-4 py-8">
      <PageHeader title="Progress" description="Your finished workouts, records and measurements." />
      <AnalyticsDashboard />
    </div>
  )
}
