import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, Lock, OctagonAlert, RotateCw } from 'lucide-react'
import { Button } from './Button'
import { cn } from '@/lib/cn'

type Tone = 'info' | 'success' | 'caution' | 'danger'

const toneText: Record<Tone, string> = {
  info: 'text-info',
  success: 'text-success',
  caution: 'text-caution',
  danger: 'text-danger',
}
const toneSurface: Record<Tone, string> = {
  info: 'border-info/50 bg-info/10',
  success: 'border-success/50 bg-success/10',
  caution: 'border-caution/50 bg-caution/10',
  danger: 'border-danger/50 bg-danger/10',
}
const toneIcon: Record<Tone, typeof Info> = {
  info: Info,
  success: CheckCircle2,
  caution: AlertTriangle,
  danger: OctagonAlert,
}

/**
 * A message on the page. Use `live` for messages that appear after an action, so screen
 * readers announce them: danger is read out at once, the others politely.
 */
export function Notice({
  tone = 'info',
  title,
  children,
  live,
  className,
}: {
  tone?: Tone
  title?: ReactNode
  children?: ReactNode
  live?: boolean
  className?: string
}) {
  const Icon = toneIcon[tone]
  const role = live ? (tone === 'danger' ? 'alert' : 'status') : undefined
  return (
    <div role={role} className={cn('flex gap-3 rounded-panel border p-4', toneSurface[tone], className)}>
      <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', toneText[tone])} aria-hidden="true" />
      <div className="min-w-0 text-fg">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cn(title && 'mt-1', 'text-sm')}>{children}</div>}
      </div>
    </div>
  )
}

/** A short status label. The words carry the meaning; colour only supports them. */
export function StatusPill({ tone = 'info', children }: { tone?: Tone | 'neutral'; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-sm font-semibold',
        tone === 'neutral' ? 'border-line bg-raised text-fg' : cn(toneSurface[tone], 'text-fg')
      )}
    >
      {children}
    </span>
  )
}

/** Placeholder shaped like the content that is loading. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('animate-pulse rounded-control bg-raised', className)} />
}

/** Says what will appear here and how to start. */
export function EmptyState({
  title,
  children,
  action,
  icon,
}: {
  title: ReactNode
  children?: ReactNode
  action?: ReactNode
  icon?: ReactNode
}) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-panel border border-dashed border-line p-6">
      {icon && <div className="text-muted">{icon}</div>}
      <p className="font-display text-heading text-fg">{title}</p>
      {children && <div className="max-w-reading text-muted">{children}</div>}
      {action}
    </div>
  )
}

/**
 * Says what failed, what is still safe, and offers a retry. One failing panel shows this
 * in its own place; it never replaces the whole page.
 */
export function ErrorState({
  title = 'This part did not load',
  children,
  onRetry,
  retrying,
}: {
  title?: ReactNode
  children?: ReactNode
  onRetry?: () => void
  retrying?: boolean
}) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-panel border border-danger/50 bg-danger/10 p-5">
      <p className="flex items-center gap-2 font-semibold text-fg">
        <OctagonAlert className="h-5 w-5 text-danger" aria-hidden="true" />
        {title}
      </p>
      <div className="text-sm text-fg">{children ?? 'Your saved data is not affected. Try again in a moment.'}</div>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry} loading={retrying} icon={<RotateCw className="h-4 w-4" aria-hidden="true" />}>
          Try again
        </Button>
      )}
    </div>
  )
}

/** For Premium features: what it does, what it costs, and what stays free. */
export function LockedState({
  feature,
  children,
  action,
}: {
  feature: ReactNode
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-panel border border-line bg-raised p-6">
      <p className="flex items-center gap-2 font-display text-heading text-fg">
        <Lock className="h-5 w-5 text-action" aria-hidden="true" />
        {feature}
      </p>
      <div className="max-w-reading text-muted">{children}</div>
      {action}
    </div>
  )
}
