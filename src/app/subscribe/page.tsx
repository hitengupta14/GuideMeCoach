'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

export default function SubscribeIndexPage() {
  const router = useRouter()

  useEffect(() => {
    router.replace('/subscribe/premium')
  }, [router])

  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-info/40 mx-auto mb-4"></div>
        <p className="text-muted">Redirecting...</p>
      </div>
    </div>
  )
}
