import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'
import { wearablesEnabled } from '@/lib/wearables'

/** The Fitbit and Google sign-in return pages exist only while wearables are on (MOB-02). */
export default function WearablesLayout({ children }: { children: ReactNode }) {
  if (!wearablesEnabled()) notFound()
  return children
}
