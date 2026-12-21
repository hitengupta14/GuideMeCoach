'use client'

import Achievements from '@/components/Achievements'
import { useSession } from '@/hooks/useSession'

export default function AchievementsPage() {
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

  if (!user) return null

  return (
    <div className="min-h-screen py-10 px-4">
      <div className="max-w-5xl mx-auto bg-surface rounded-lg shadow p-6">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-fg">Achievements</h1>
          <p className="text-muted">Earn badges by completing workouts and hitting milestones.</p>
        </div>
        <Achievements userId={user.id} />
      </div>
    </div>
  )
}
