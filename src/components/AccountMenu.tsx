'use client'

import Link from 'next/link'
import { Menu, MenuButton, MenuItem, MenuItems, MenuSeparator } from '@headlessui/react'
import { ChevronDown, Download, LogOut, Salad, Settings, Shield, Star, UserRound, type LucideIcon } from 'lucide-react'
import { csrfFetch } from '@/lib/csrf-client'

/**
 * The signed-in account menu. Loaded just after the page (PERF-04): the menu library is about
 * 20 KB compressed, and the header shows an identical button until it arrives.
 */
type MenuLink = { href: string; label: string; icon: LucideIcon }

export default function AccountMenu({ name, email, isAdmin }: { name?: string | null; email?: string | null; isAdmin: boolean }) {
  const links: MenuLink[] = [
    { href: '/profile', label: 'Profile and health', icon: UserRound },
    { href: '/pricing', label: 'Premium', icon: Star },
    { href: '/nutrition', label: 'Nutrition', icon: Salad },
    { href: '/tools', label: 'Export and tools', icon: Download },
    { href: '/settings', label: 'Settings', icon: Settings },
  ]
  if (isAdmin) links.push({ href: '/admin', label: 'Admin', icon: Shield })

  const logOut = async () => {
    try {
      await csrfFetch('/api/auth/logout', { method: 'POST' })
    } finally {
      // A full load: nothing cached for this person stays in the tab, and no signed-in page
      // redirects to sign-in on the way out.
      window.location.assign('/')
    }
  }

  return (
    <Menu as="div" className="relative">
      <MenuButton className="inline-flex min-h-11 items-center gap-2 rounded-control px-2 hover:bg-raised">
        <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-raised font-display font-bold text-fg">
          {name?.charAt(0).toUpperCase() || 'U'}
        </span>
        <span className="hidden max-w-[8rem] truncate font-semibold text-fg sm:inline">{name?.split(' ')[0]}</span>
        <span className="sr-only">Account menu</span>
        <ChevronDown className="h-4 w-4 text-muted" aria-hidden="true" />
      </MenuButton>
      <MenuItems
        anchor="bottom end"
        transition
        className="z-[60] mt-2 w-64 rounded-panel border border-line bg-surface p-1 text-fg shadow-2xl outline-none transition duration-feedback data-[closed]:opacity-0"
      >
        <div className="px-3 py-2">
          <p className="truncate font-semibold">{name}</p>
          <p className="truncate text-sm text-muted">{email}</p>
        </div>
        <MenuSeparator className="my-1 h-px bg-line" />
        {links.map((link) => (
          <MenuItem key={link.href}>
            <Link href={link.href} className="flex min-h-11 items-center gap-3 rounded-control px-3 data-[focus]:bg-raised">
              <link.icon className="h-5 w-5 text-muted" aria-hidden="true" />
              {link.label}
            </Link>
          </MenuItem>
        ))}
        <MenuSeparator className="my-1 h-px bg-line" />
        <MenuItem>
          <button type="button" onClick={logOut} className="flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-left data-[focus]:bg-raised">
            <LogOut className="h-5 w-5 text-muted" aria-hidden="true" />
            Log out
          </button>
        </MenuItem>
      </MenuItems>
    </Menu>
  )
}
