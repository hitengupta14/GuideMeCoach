import 'server-only'

import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { users } from '@/db/schema'
import { revokeAllUserTokens } from '@/lib/refresh-token'

/**
 * Signs an existing account in with Google.
 *
 * Someone could register with another person's email and a password, and wait. If that person
 * later signs in with Google, the account would be theirs but the stranger's password would
 * still work. So: Google must have verified the email, and if our account was never verified,
 * its password is removed and its sessions are ended before Google takes over.
 */
export async function linkGoogleSignIn(
  user: { id: string; emailVerified: boolean | null; name: string | null },
  google: { emailVerified: boolean; name: string }
): Promise<{ ok: true } | { ok: false; reason: 'google_email_unverified' }> {
  if (!google.emailVerified) return { ok: false, reason: 'google_email_unverified' }

  const now = new Date()
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        emailVerified: true,
        emailVerificationToken: null,
        emailVerificationTokenExpiry: null,
        ...(user.emailVerified ? {} : { passwordHash: null, passwordResetToken: null, passwordResetTokenExpiry: null }),
        name: google.name || user.name,
        lastLoginAt: now,
        updatedAt: now,
      })
      .where(eq(users.id, user.id))
    if (!user.emailVerified) await revokeAllUserTokens(user.id, tx)
  })
  return { ok: true }
}
