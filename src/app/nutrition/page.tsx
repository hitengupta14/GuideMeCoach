'use client'

import { useSession } from '@/hooks/useSession'
import NutritionGuidanceComponent from '@/components/NutritionGuidanceComponent'

export default function NutritionPage() {
  const { user, isLoading } = useSession({ required: true })

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-raised">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-action-fill mx-auto mb-4"></div>
          <p className="text-muted">Loading...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-raised">
      <header className="bg-surface shadow-sm border-b border-line">
        <div className="container py-8">
          <h1 className="text-3xl sm:text-4xl font-bold text-fg">Nutrition Guidance</h1>
          <p className="text-muted mt-2">
            Personalized nutrition recommendations based on your fitness profile
          </p>
        </div>
      </header>

      <div className="container py-12">
        <div className="bg-surface rounded-2xl border border-line shadow-sm p-6 sm:p-8">
          <NutritionGuidanceComponent userId={user!.id} />
        </div>
      </div>
    </div>
  )
}
