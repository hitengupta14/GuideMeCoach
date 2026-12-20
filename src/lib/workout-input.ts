import { z } from 'zod'

const blankToUndefined = (value: unknown) =>
  value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value

const optionalNumber = (schema: z.ZodNumber) =>
  z.preprocess(blankToUndefined, z.coerce.number().pipe(schema).optional())

export const weightInput = optionalNumber(
  z.number().min(0, 'Weight cannot be negative').max(1000, 'Weight must be 1000 kg or less')
)

// Some clients send 0 when no effort was entered.
export const rpeInput = z.preprocess(
  (value) => (value === 0 || value === '0' ? undefined : value),
  optionalNumber(z.number().min(1, 'Effort must be 1-10').max(10, 'Effort must be 1-10'))
)

export const setInput = z.object({
  weight: weightInput,
  rpe: rpeInput,
  completedReps: optionalNumber(
    z.number().int('Reps must be a whole number').min(0, 'Reps cannot be negative').max(1000)
  ),
})

export const logInput = z.object({ weight: weightInput, rpe: rpeInput })

export const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? 'Invalid workout data'
