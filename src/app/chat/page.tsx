'use client'

import { useEffect, useState } from 'react'
import Chatbot from '@/components/Chatbot'
import UpgradeModal from '@/components/UpgradeModal'
import { useAIQuota } from '@/hooks/useAIQuota'
import { useSession } from '@/hooks/useSession'
import { PremiumPageGuard } from '@/components/PremiumPageGuard'

export default function ChatPage() {
  const [showUpgradeModal, setShowUpgradeModal] = useState(false)
  const { user, isLoading } = useSession()
  const { quotas, canAccessFeature } = useAIQuota()

  // Show upgrade prompt for free users (avoid setState during render).
  useEffect(() => {
    if (!isLoading && user && !user.isPremium) {
      setShowUpgradeModal(true)
    }
  }, [isLoading, user])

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

  if (!user) {
    return null
  }

  return (
    <PremiumPageGuard featureName="Coach chat">
      <>
        <UpgradeModal
          isOpen={showUpgradeModal}
          onClose={() => setShowUpgradeModal(false)}
          feature="chat"
        />
        <div className="min-h-screen p-4">
          <Chatbot />
        </div>
      </>
    </PremiumPageGuard>
  )
}
