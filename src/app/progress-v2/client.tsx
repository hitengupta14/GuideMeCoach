'use client'

import { useSession } from '@/hooks/useSession'
import UserEngagementComponent from '@/components/UserEngagementComponent'

export default function UserEngagementPage() {
  const { isLoading } = useSession({ required: true })

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-raised">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-action-fill mx-auto mb-4" />
          <p className="text-muted">Loading...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-raised">
      <header className="bg-surface shadow-sm border-b border-line">
        <div className="container py-8">
          <h1 className="text-3xl sm:text-4xl font-bold text-fg">Calendar and goals</h1>
          <p className="text-muted mt-1">Track achievements and celebrate milestones</p>
        </div>
      </header>

      <div className="container py-12">
        <UserEngagementComponent />
      </div>
    </div>
  )
}
