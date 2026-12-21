import { useId, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Page title with an optional line of context and actions on the right. */
export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <header className={cn('flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0">
        <h1 className="font-display text-title text-fg">{title}</h1>
        {description && <p className="mt-1 max-w-reading text-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-3">{actions}</div>}
    </header>
  )
}

/**
 * A distinct topic on a page, named by its heading for screen readers.
 * Separate panels by tone and space; do not put panels inside panels.
 */
export function Panel({
  title,
  description,
  actions,
  tone = 'surface',
  className,
  children,
}: {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  tone?: 'surface' | 'danger'
  className?: string
  children: ReactNode
}) {
  const id = useId()
  return (
    <section
      aria-labelledby={title ? id : undefined}
      className={cn(
        'rounded-panel bg-surface p-5 sm:p-6',
        tone === 'danger' && 'border border-danger/60',
        className
      )}
    >
      {(title || actions) && (
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            {title && (
              <h2 id={id} className={cn('font-display text-heading', tone === 'danger' ? 'text-danger' : 'text-fg')}>
                {title}
              </h2>
            )}
            {description && <p className="mt-1 text-sm text-muted">{description}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  )
}
