import type { users } from '@/db/schema'

type UserRow = typeof users.$inferSelect

// Never send these to any client, including admins and the account owner.
const SECRET_FIELDS = [
  'passwordHash',
  'emailVerificationToken',
  'emailVerificationTokenExpiry',
  'passwordResetToken',
  'passwordResetTokenExpiry',
] as const

export type SafeUser = Omit<UserRow, (typeof SECRET_FIELDS)[number]>

/** Removes password and token fields from a user row before it leaves the server. */
export function toSafeUser<T extends Partial<UserRow>>(user: T): Omit<T, (typeof SECRET_FIELDS)[number]> {
  const copy: Record<string, unknown> = { ...user }
  for (const field of SECRET_FIELDS) delete copy[field]
  return copy as Omit<T, (typeof SECRET_FIELDS)[number]>
}
