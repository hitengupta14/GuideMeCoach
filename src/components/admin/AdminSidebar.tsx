'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { 
  HomeIcon, 
  UsersIcon, 
  BeakerIcon, 
  ChartBarIcon, 
  CpuChipIcon, 
  BanknotesIcon,
  EnvelopeIcon,
  ShieldCheckIcon,
  Cog6ToothIcon,
  DocumentTextIcon,
} from '@heroicons/react/24/outline'
import { getAdminPermissions } from '@/lib/admin-permissions'

interface AdminSidebarProps {
  role: 'super_admin' | 'content_admin' | 'support_admin'
  /** On phones and small tablets the menu is a drawer; on wide screens it is always shown (UX-06). */
  open: boolean
  onClose: () => void
}

export default function AdminSidebar({ role, open, onClose }: AdminSidebarProps) {
  const pathname = usePathname()
  const permissions = getAdminPermissions(role)
  const firstLink = useRef<HTMLAnchorElement>(null)

  // Close after choosing a page, and on Escape; move focus into the drawer when it opens.
  const lastPath = useRef(pathname)
  useEffect(() => {
    if (lastPath.current !== pathname) {
      lastPath.current = pathname
      onClose()
    }
  }, [pathname, onClose])
  useEffect(() => {
    if (!open) return
    firstLink.current?.focus()
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const navigation = [
    { name: 'Dashboard', href: '/admin', icon: HomeIcon, show: true },
    { 
      name: 'Users', 
      href: '/admin/users', 
      icon: UsersIcon, 
      show: permissions.canManageUsers || permissions.canViewAnalytics 
    },
    { 
      name: 'Exercises', 
      href: '/admin/exercises', 
      icon: BeakerIcon, 
      show: permissions.canManageExercises 
    },
    { 
      name: 'Analytics', 
      href: '/admin/analytics', 
      icon: ChartBarIcon, 
      show: permissions.canViewAnalytics 
    },
    {
      name: 'Metrics',
      href: '/admin/metrics',
      icon: ChartBarIcon,
      show: permissions.canViewAnalytics,
    },
    { 
      name: 'AI Monitoring', 
      href: '/admin/ai-monitoring', 
      icon: CpuChipIcon, 
      show: permissions.canViewAnalytics 
    },
    { 
      name: 'Billing', 
      href: '/admin/subscriptions', 
      icon: BanknotesIcon, 
      show: permissions.canManageSubscriptions 
    },
    { 
      name: 'Email Campaigns', 
      href: '/admin/emails', 
      icon: EnvelopeIcon, 
      show: permissions.canManageSystem 
    },
    { 
      name: 'Activity Logs', 
      href: '/admin/logs', 
      icon: DocumentTextIcon, 
      show: true 
    },
    { 
      name: 'Audit Logs', 
      href: '/admin/audit-logs', 
      icon: DocumentTextIcon, 
      show: permissions.canManageUsers 
    },
    { 
      name: 'Admin Users', 
      href: '/admin/admin-users', 
      icon: ShieldCheckIcon, 
      show: permissions.canManageAdmins 
    },
    { 
      name: 'Settings', 
      href: '/admin/settings', 
      icon: Cog6ToothIcon, 
      show: permissions.canManageSystem 
    },
  ].filter(item => item.show)

  return (
    <>
      {open && (
        <button
          type="button"
          aria-label="Close menu"
          onClick={onClose}
          className="fixed inset-0 top-16 z-30 bg-black/40 lg:hidden"
        />
      )}
      <aside
        id="admin-navigation"
        className={`fixed left-0 top-16 z-40 h-[calc(100dvh-4rem)] w-64 max-w-[85vw] overflow-y-auto border-r border-gray-200 bg-white transition-transform dark:border-gray-700 dark:bg-gray-800 motion-reduce:transition-none lg:visible lg:translate-x-0 ${
          open ? 'visible translate-x-0' : 'invisible -translate-x-full'
        }`}
      >
        <nav aria-label="Admin" className="p-4 space-y-1">
          {navigation.map((item, index) => {
            const isActive = item.href === '/admin' ? pathname === '/admin' : pathname === item.href || pathname.startsWith(`${item.href}/`)
            return (
              <Link
                key={item.name}
                ref={index === 0 ? firstLink : undefined}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-11 items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                  isActive
                    ? 'bg-blue-50 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400'
                    : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                }`}
              >
                <item.icon className="w-5 h-5" aria-hidden="true" />
                <span className="font-medium">{item.name}</span>
              </Link>
            )
          })}
        </nav>
      </aside>
    </>
  )
}
