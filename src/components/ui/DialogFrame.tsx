'use client'

import { Dialog as HDialog, DialogBackdrop, DialogPanel, DialogTitle, Description } from '@headlessui/react'
import { type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from './Button'
import { cn } from '@/lib/cn'

export type DialogProps = {
  open: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md'
}

/** The Headless UI dialog. Use Dialog from './Dialog', which loads this when first opened. */
export default function DialogFrame({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: DialogProps) {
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

