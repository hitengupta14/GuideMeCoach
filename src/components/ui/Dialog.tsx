'use client'

import { Dialog as HDialog, DialogBackdrop, DialogPanel, DialogTitle, Description } from '@headlessui/react'
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from './Button'
import { cn } from '@/lib/cn'

/**
 * A dialog that traps focus, closes on Escape and returns focus to what opened it.
 * Actions go in `footer`; the first focusable element gets focus when it opens.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md'
}) {
  return (
    <HDialog open={open} onClose={onClose} className="relative z-[60]">
      <DialogBackdrop
        transition
        className="fixed inset-0 bg-black/60 transition-opacity duration-panel data-[closed]:opacity-0"
      />
      <div className="fixed inset-0 flex items-end justify-center p-0 sm:items-center sm:p-4">
        <DialogPanel
          transition
          className={cn(
            'w-full max-h-[90vh] overflow-y-auto rounded-t-panel border border-line bg-surface p-6 text-fg shadow-2xl',
            'transition duration-panel data-[closed]:translate-y-4 data-[closed]:opacity-0 sm:rounded-panel',
            size === 'sm' ? 'sm:max-w-sm' : 'sm:max-w-md'
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <DialogTitle className="font-display text-heading">{title}</DialogTitle>
            <button
              type="button"
              onClick={onClose}
              className="-mr-2 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-fg"
            >
              <X className="h-5 w-5" aria-hidden="true" />
              <span className="sr-only">Close</span>
            </button>
          </div>
          {description && <Description className="mt-2 text-muted">{description}</Description>}
          {children && <div className="mt-5">{children}</div>}
          {footer && <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">{footer}</div>}
        </DialogPanel>
      </div>
    </HDialog>
  )
}

type ConfirmOptions = {
  title: string
  body?: ReactNode
  /** Names the action, for example "Delete account". */
  confirmLabel: string
  cancelLabel?: string
  danger?: boolean
}

const ConfirmContext = createContext<((options: ConfirmOptions) => Promise<boolean>) | null>(null)

/** Lets any component ask a yes/no question in a real dialog instead of window.confirm. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  // The last question stays in place while the dialog animates closed, so it never shows empty.
  const [options, setOptions] = useState<ConfirmOptions | null>(null)
  const [open, setOpen] = useState(false)
  const resolver = useRef<((value: boolean) => void) | null>(null)

  const confirm = useCallback((next: ConfirmOptions) => {
    resolver.current?.(false)
    setOptions(next)
    setOpen(true)
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve
    })
  }, [])

  const settle = (value: boolean) => {
    resolver.current?.(value)
    resolver.current = null
    setOpen(false)
  }

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Dialog
        open={open}
        onClose={() => settle(false)}
        title={options?.title ?? ''}
        description={options?.body}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => settle(false)}>
              {options?.cancelLabel ?? 'Cancel'}
            </Button>
            <Button variant={options?.danger ? 'danger' : 'primary'} onClick={() => settle(true)}>
              {options?.confirmLabel}
            </Button>
          </>
        }
      />
    </ConfirmContext.Provider>
  )
}

export function useConfirm() {
  const confirm = useContext(ConfirmContext)
  if (!confirm) throw new Error('useConfirm must be used inside ConfirmProvider')
  return confirm
}
