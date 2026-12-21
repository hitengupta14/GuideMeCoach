'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession } from '@/hooks/useSession'
import { cn } from '@/lib/cn'
import { locate } from './destinations'
import { useIsNavFocused } from './focus'

/** The pages inside the current destination, as a row of links under the header. */
export function SectionTabs() {
  const pathname = usePathname()
  const { user } = useSession({ required: false })
  const focused = useIsNavFocused()
  const place = locate(pathname)

  if (!user || focused || !place || place.destination.sections.length < 2) return null

  return (
    <nav aria-label={`${place.destination.label} sections`} className="border-b border-line bg-canvas">
      <ul className="mx-auto flex max-w-content gap-1 overflow-x-auto px-4">
        {place.destination.sections.map((section) => {
          const active = place.section?.href === section.href
          return (
            <li key={section.href} className="shrink-0">
              <Link
                href={section.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative inline-flex min-h-11 items-center px-3 text-sm font-semibold transition-colors duration-feedback',
                  active ? 'text-fg' : 'text-muted hover:text-fg'
                )}
              >
                {section.label}
                {active && <span aria-hidden="true" className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-action-fill" />}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
