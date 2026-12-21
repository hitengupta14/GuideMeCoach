'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession } from '@/hooks/useSession'
import { cn } from '@/lib/cn'
import { DESTINATIONS, locate } from './destinations'
import { useIsNavFocused } from './focus'

/** The five destinations as a labelled bar on phones and tablets. Desktop uses the header. */
export function BottomNav() {
  const pathname = usePathname()
  const { user } = useSession({ required: false })
  const focused = useIsNavFocused()

  if (!user || focused) return null
  if (pathname?.startsWith('/admin') || pathname?.startsWith('/auth')) return null

  const current = locate(pathname)?.destination.key

  return (
    <>
      {/* Keeps the end of the page clear of the fixed bar. */}
      <div aria-hidden="true" className="h-[calc(4rem+env(safe-area-inset-bottom))] lg:hidden" />
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="mx-auto grid h-16 max-w-content grid-cols-5">
          {DESTINATIONS.map((d) => {
            const active = current === d.key
            return (
              <li key={d.key} className="flex">
                <Link
                  href={d.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex flex-1 flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors duration-feedback',
                    active ? 'text-fg' : 'text-muted hover:text-fg'
                  )}
                >
                  <span
                    className={cn(
                      'flex h-7 w-12 items-center justify-center rounded-full',
                      active && 'bg-action-fill text-on-action'
                    )}
                  >
                    <d.icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  {d.label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </>
  )
}
