'use client'

import { useSession } from '@/hooks/useSession'
import PolishFeaturesComponent from '@/components/PolishFeaturesComponent'

export default function PolishFeaturesPage() {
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
          <h1 className="text-3xl font-bold text-fg">Tools & Features</h1>
          <p className="text-muted mt-1">Export, filter, and customize your experience</p>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 py-12">
        <PolishFeaturesComponent />
      </div>
    </div>
  )
}
