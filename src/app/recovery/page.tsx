'use client'

import RecoveryHealthComponent from '@/components/RecoveryHealthComponent'
import WeeklyCheckinCard from '@/components/WeeklyCheckinCard'
import { useSession } from '@/hooks/useSession'

export default function RecoveryPage() {
  const { isLoading } = useSession({ required: true })

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-action-fill mx-auto mb-4" />
          <p className="text-muted">Loading...</p>
        </div>
      </div>
    )
  }

	  return (
	    <div className="min-h-screen">
	      <header className="bg-surface shadow">
	        <div className="max-w-7xl mx-auto px-4 py-6">
          <h1 className="text-3xl font-bold text-fg">Recovery & Health</h1>
          <p className="text-muted mt-1">Optimize your recovery and maximize results</p>
        </div>
	      </header>

	      <div className="max-w-7xl mx-auto px-4 py-12">
	        <WeeklyCheckinCard />
	        <RecoveryHealthComponent />
	      </div>
	    </div>
	  )
}
