import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { verifySession } from '@/lib/auth-helpers'
import { eraseAccount } from '@/lib/account-deletion'
import { logger } from '@/lib/logger'
import { withApiTelemetry } from '@/lib/api-telemetry'

export const dynamic = 'force-dynamic'

const deleteSchema = z.object({
  confirm: z.literal(true),
  reason: z.string().max(500).optional(),
})

/**
 * POST /api/account/delete
 * Deletes the authenticated user's personal data and signs them out everywhere.
 * See src/lib/account-deletion.ts for what is kept and why.
 */
async function deleteAccount(request: NextRequest) {
  try {
    const userId = await verifySession(request)
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const parsed = deleteSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Invalid request',
          issues: parsed.error.issues,
        },
        { status: 400 }
      )
    }

    const reason = parsed.data.reason || 'User requested account deletion'

    // Deletes workouts, health, chat, AI, wearable and video records, ends every session, and
    // anonymises the account. Payment records are kept for accounting, without personal details.
    const { storedVideoFiles } = await eraseAccount(userId, reason)

    logger.info('User account deleted', { userId, storedVideoFiles })

    const response = NextResponse.json({ success: true, message: 'Account deleted' })
    for (const name of ['session', 'refresh_token', 'csrf-token']) {
      response.cookies.set(name, '', { path: '/', maxAge: 0 })
    }
    return response
  } catch (error) {
    logger.error('Account deletion failed', error as Error)
    return NextResponse.json({ error: 'Failed to delete account' }, { status: 500 })
  }
}

export const POST = withApiTelemetry(deleteAccount, { name: 'account.delete' })
