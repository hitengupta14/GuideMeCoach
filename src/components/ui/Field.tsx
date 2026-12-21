'use client'

import {
  createContext,
  forwardRef,
  useContext,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { cn } from '@/lib/cn'

/**
 * One field: visible label, optional hint, then error, all linked to the control so
 * screen readers announce them (UX-04). Put exactly one TextInput, Select or Textarea inside.
 */
type FieldIds = { id: string; describedBy?: string; invalid: boolean; required?: boolean }
const FieldContext = createContext<FieldIds | null>(null)

export function Field({
  label,
  hint,
  error,
  required,
  optional,
  className,
  children,
}: {
  label: ReactNode
  hint?: ReactNode
  error?: string | null
  required?: boolean
  /** Adds "(optional)" after the label, on forms where most fields are required. */
  optional?: boolean
  className?: string
  children: ReactNode
}) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined

  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="block text-sm font-semibold text-fg">
        {label}
        {optional && <span className="ml-1 font-normal text-muted">(optional)</span>}
      </label>
      {hint && (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      )}
      <FieldContext.Provider value={{ id, describedBy, invalid: Boolean(error), required }}>{children}</FieldContext.Provider>
      {error && (
        <p id={errorId} className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  )
}

function useFieldProps() {
  const field = useContext(FieldContext)
  if (!field) throw new Error('Inputs from components/ui/Field must be placed inside <Field>')
  return {
    id: field.id,
    'aria-describedby': field.describedBy,
    'aria-invalid': field.invalid || undefined,
    required: field.required,
  }
}

export const controlClasses =
  'block w-full min-h-11 rounded-control border bg-surface px-3 text-base text-fg placeholder:text-muted ' +
  'border-border-strong aria-[invalid=true]:border-danger aria-[invalid=true]:border-2 ' +
  'disabled:cursor-not-allowed disabled:bg-raised disabled:text-muted'

type TextInputProps = InputHTMLAttributes<HTMLInputElement> & {
  /** Shown after the value, for example "kg" or "min". Also read out with the field. */
  unit?: string
}

export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(function TextInput(
  { unit, className, type = 'text', inputMode, ...rest },
  ref
) {
  const field = useFieldProps()
  // Decimal keypad on phones for number fields (weights have decimals).
  const mode = inputMode ?? (type === 'number' ? 'decimal' : undefined)
  const input = (
    <input
      ref={ref}
      type={type}
      inputMode={mode}
      {...field}
      {...rest}
      className={cn(controlClasses, unit && 'pr-12', 'tabular', className)}
    />
  )
  if (!unit) return input
  return (
    <div className="relative">
      {input}
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted" aria-hidden="true">
        {unit}
      </span>
    </div>
  )
})

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest },
  ref
) {
  const field = useFieldProps()
  return (
    <select ref={ref} {...field} {...rest} className={cn(controlClasses, 'pr-8', className)}>
      {children}
    </select>
  )
})

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, rows = 4, ...rest },
  ref
) {
  const field = useFieldProps()
  return <textarea ref={ref} rows={rows} {...field} {...rest} className={cn(controlClasses, 'py-2', className)} />
})

/**
 * An on/off setting: the whole row is the label, and it is announced as a switch.
 * Uses a real checkbox, so keyboard and screen readers work without extra code.
 */
export function Switch({
  label,
  description,
  checked,
  onChange,
  disabled,
}: {
  label: ReactNode
  description?: ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className="block font-medium text-fg">{label}</span>
        {description && (
          <span id={`${id}-description`} className="mt-0.5 block text-sm text-muted">
            {description}
          </span>
        )}
      </label>
      <span className="relative inline-flex shrink-0 items-center">
        <input
          id={id}
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          aria-describedby={description ? `${id}-description` : undefined}
          onChange={(event) => onChange(event.target.checked)}
          className="peer h-7 w-12 cursor-pointer appearance-none rounded-full border border-border-strong bg-raised transition-colors duration-feedback checked:border-transparent checked:bg-action-fill disabled:cursor-not-allowed disabled:opacity-60"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1 h-5 w-5 rounded-full bg-muted transition-transform duration-feedback peer-checked:translate-x-5 peer-checked:bg-on-action"
        />
      </span>
    </div>
  )
}
