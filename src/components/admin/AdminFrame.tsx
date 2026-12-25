'use client'

import { useCallback, useRef, useState, type ReactNode } from 'react'
import type { User } from '@/db/schema'
import AdminHeader from './AdminHeader'
import AdminSidebar from './AdminSidebar'

/**
 * The admin header, menu and page area (UX-06). Below the lg breakpoint the menu is a drawer
 * opened from the header, so pages get the full width of a phone; on wide screens it stays open.
 */
export default function AdminFrame({ user, children }: { user: User; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => {
    setOpen((wasOpen) => {
      if (wasOpen) menuButton.current?.focus()
      return false
    })
  }, [])

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <AdminHeader user={user} menuOpen={open} onToggleMenu={() => setOpen((o) => !o)} menuButtonRef={menuButton} />
      <AdminSidebar role={user.adminRole as 'super_admin' | 'content_admin' | 'support_admin'} open={open} onClose={close} />
      <div className="min-w-0 px-4 pb-10 pt-20 sm:px-6 lg:ml-64 lg:px-8 lg:pt-24">{children}</div>
    </div>
  )
}
