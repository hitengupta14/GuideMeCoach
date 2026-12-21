'use client'

import { useSession } from '@/hooks/useSession'
import FormFeedbackComponent from '@/components/FormFeedbackComponent'

export default function FormFeedbackPage() {
  const { isLoading } = useSession({ required: true })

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
    <div className="min-h-screen">
      <header className="bg-surface shadow border-b border-line">
        <div className="max-w-7xl mx-auto px-4 py-6">
          <h1 className="text-3xl font-bold text-fg">Form Feedback & Consultation</h1>
          <p className="text-muted mt-2">Get AI-powered feedback on your exercise form and technique</p>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 py-12">
        <div className="bg-surface rounded-lg shadow-lg p-8">
          <FormFeedbackComponent defaultExerciseName="" />
        </div>
      </div>
    </div>
  )
}
