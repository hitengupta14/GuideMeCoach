'use client'

import { useParams } from 'next/navigation'
import ViewPlanComponent from '@/components/ViewPlanComponent'
import { useSession } from '@/hooks/useSession'

export default function ViewPlanPage() {
  const params = useParams()
  const { isLoading } = useSession({ required: true })

  const planId = params?.id as string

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
      <ViewPlanComponent planId={planId} />
    </div>
  )
}
