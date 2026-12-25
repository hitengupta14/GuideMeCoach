'use client'

import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { useEffect, useState, type ComponentType } from 'react'
import { ChevronDown, Moon, Sun } from 'lucide-react'
import { useTheme } from './ThemeProvider'
import { useSession } from '@/hooks/useSession'
import { ButtonLink } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { DESTINATIONS, locate } from './nav/destinations'

export function Header() {
  const { user } = useSession({ required: false })
  const pathname = usePathname()
  const current = locate(pathname)?.destination.key

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
      <div className="mx-auto flex h-16 max-w-content items-center justify-between gap-4 px-4">
        <Link href={user ? '/today' : '/'} className="flex items-center gap-2.5 rounded-control">
          {/* Decorative: the name next to it is the link text. */}
          <Image src="/brand/guidemecoach-mark.svg" alt="" width={28} height={28} className="h-7 w-7" priority />
          <span className="font-display text-lg font-bold text-fg">GuideMeCoach</span>
        </Link>

        {user ? (
          <nav aria-label="Main" className="hidden lg:block">
            <ul className="flex items-center gap-1">
              {DESTINATIONS.map((d) => {
                const active = current === d.key
                return (
                  <li key={d.key}>
                    <Link
                      href={d.href}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'relative inline-flex min-h-11 items-center gap-2 rounded-control px-3 font-semibold transition-colors duration-feedback',
                        active ? 'text-fg' : 'text-muted hover:bg-raised hover:text-fg'
                      )}
                    >
                      <d.icon className="h-5 w-5" aria-hidden="true" />
                      {d.label}
                      {active && <span aria-hidden="true" className="absolute inset-x-3 -bottom-[11px] h-[3px] rounded-full bg-action-fill" />}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </nav>
        ) : (
          <nav aria-label="Main" className="hidden items-center gap-1 sm:flex">
            <Link href="/exercises" className="inline-flex min-h-11 items-center rounded-control px-3 font-semibold text-muted hover:bg-raised hover:text-fg">
              Exercises
            </Link>
            <Link href="/pricing" className="inline-flex min-h-11 items-center rounded-control px-3 font-semibold text-muted hover:bg-raised hover:text-fg">
              Pricing
            </Link>
          </nav>
        )}

        <div className="flex items-center gap-2">
          <ThemeToggle />
          {user ? (
            <AccountMenu name={user.name} email={user.email} isAdmin={Boolean(user.isAdmin)} />
          ) : (
            <>
              {/* Phones have room for one: returning people need Log in here, and the home page
                  and every Premium gate already offer sign-up. */}
              <Link href="/auth/login" className="inline-flex min-h-11 items-center rounded-control px-3 font-semibold text-fg hover:bg-raised">
                Log in
              </Link>
              <ButtonLink href="/auth/signup" className="hidden sm:inline-flex">Sign up</ButtonLink>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

function ThemeToggle() {
  const { theme, toggleTheme } = useTheme()
  const next = theme === 'dark' ? 'light' : 'dark'
  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="inline-flex h-11 w-11 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-fg"
    >
      {theme === 'dark' ? <Sun className="h-5 w-5" aria-hidden="true" /> : <Moon className="h-5 w-5" aria-hidden="true" />}
      <span className="sr-only">Switch to {next} theme</span>
    </button>
  )
}

type AccountMenuProps = { name?: string | null; email?: string | null; isAdmin: boolean }
let LoadedMenu: ComponentType<AccountMenuProps> | null = null

/** Shows the menu button at once and swaps in the real menu when its code has loaded. */
function AccountMenu(props: AccountMenuProps) {
  const [Menu, setMenu] = useState(() => LoadedMenu)
  useEffect(() => {
    if (Menu) return
    let live = true
    import('./AccountMenu').then((m) => {
      LoadedMenu = m.default
      if (live) setMenu(() => m.default)
    })
    return () => {
      live = false
    }
  }, [Menu])
  if (Menu) return <Menu {...props} />
  return (
    <button type="button" aria-haspopup="menu" className="inline-flex min-h-11 items-center gap-2 rounded-control px-2 hover:bg-raised">
      <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-raised font-display font-bold text-fg">
        {props.name?.charAt(0).toUpperCase() || 'U'}
      </span>
      <span className="hidden max-w-[8rem] truncate font-semibold text-fg sm:inline">{props.name?.split(' ')[0]}</span>
      <span className="sr-only">Account menu</span>
      <ChevronDown className="h-4 w-4 text-muted" aria-hidden="true" />
    </button>
  )
}
