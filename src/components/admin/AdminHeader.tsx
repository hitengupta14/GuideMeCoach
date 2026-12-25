'use client'

import { User } from '@/db/schema'
import { Menu, Transition } from '@headlessui/react'
import { Fragment, type Ref } from 'react'
import { Bars3Icon, ChevronDownIcon, XMarkIcon } from '@heroicons/react/24/outline'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { csrfFetch } from '@/lib/csrf-client'

interface AdminHeaderProps {
  user: User
  menuOpen: boolean
  onToggleMenu: () => void
  menuButtonRef: Ref<HTMLButtonElement>
}

export default function AdminHeader({ user, menuOpen, onToggleMenu, menuButtonRef }: AdminHeaderProps) {
  const router = useRouter()
  const signOut = async () => {
    try {
      await csrfFetch('/api/auth/logout', { method: 'POST' })
    } finally {
      router.push('/')
      router.refresh()
    }
  }

  const getRoleBadge = (role: string | null) => {
    switch (role) {
      case 'super_admin':
        return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-purple-100 text-purple-800">Super Admin</span>
      case 'content_admin':
        return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-blue-100 text-blue-800">Content Admin</span>
      case 'support_admin':
        return <span className="px-2 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-800">Support Admin</span>
      default:
        return null
    }
  }

  return (
    <header className="fixed top-0 left-0 right-0 h-16 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 z-50">
      <div className="h-full px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={onToggleMenu}
            aria-expanded={menuOpen}
            aria-controls="admin-navigation"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700 lg:hidden"
          >
            {menuOpen ? <XMarkIcon className="h-6 w-6" aria-hidden="true" /> : <Bars3Icon className="h-6 w-6" aria-hidden="true" />}
            <span className="sr-only">{menuOpen ? 'Close menu' : 'Open menu'}</span>
          </button>
          <Link href="/admin" className="truncate text-xl sm:text-2xl font-bold text-blue-600 dark:text-blue-400">
            GuideMeCoach
          </Link>
          <span className="hidden sm:inline px-3 py-1 text-sm font-semibold rounded-full bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200">
            Admin
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-4">
          <span className="hidden md:inline">{getRoleBadge(user.adminRole)}</span>
          
          <Menu as="div" className="relative">
            <Menu.Button className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors">
              <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center font-semibold">
                {user.name?.[0] || user.email[0].toUpperCase()}
              </div>
              <span className="hidden md:inline text-sm font-medium text-gray-700 dark:text-gray-300">
                {user.name || user.email}
              </span>
              <span className="sr-only md:hidden">Account menu</span>
              <ChevronDownIcon className="w-4 h-4 text-gray-500" />
            </Menu.Button>

            <Transition
              as={Fragment}
              enter="transition ease-out duration-100"
              enterFrom="transform opacity-0 scale-95"
              enterTo="transform opacity-100 scale-100"
              leave="transition ease-in duration-75"
              leaveFrom="transform opacity-100 scale-100"
              leaveTo="transform opacity-0 scale-95"
            >
              <Menu.Items className="absolute right-0 mt-2 w-56 origin-top-right rounded-lg bg-white dark:bg-gray-800 shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none">
                <div className="p-2">
                  <Menu.Item>
                    {({ active }) => (
                      <Link
                        href="/today"
                        className={`${
                          active ? 'bg-gray-100 dark:bg-gray-700' : ''
                        } group flex w-full items-center rounded-md px-3 py-2 text-sm text-gray-700 dark:text-gray-300`}
                      >
                        Back to Main App
                      </Link>
                    )}
                  </Menu.Item>
                  <Menu.Item>
                    {({ active }) => (
                      <Link
                        href="/profile"
                        className={`${
                          active ? 'bg-gray-100 dark:bg-gray-700' : ''
                        } group flex w-full items-center rounded-md px-3 py-2 text-sm text-gray-700 dark:text-gray-300`}
                      >
                        My Profile
                      </Link>
                    )}
                  </Menu.Item>
                  <Menu.Item>
                    {({ active }) => (
                      <button
                        type="button"
                        onClick={signOut}
                        className={`${
                          active ? 'bg-red-50 dark:bg-red-900/20 text-red-600' : 'text-gray-700 dark:text-gray-300'
                        } group flex w-full items-center rounded-md px-3 py-2 text-sm`}
                      >
                        Sign Out
                      </button>
                    )}
                  </Menu.Item>
                </div>
              </Menu.Items>
            </Transition>
          </Menu>
        </div>
      </div>
    </header>
  )
}
