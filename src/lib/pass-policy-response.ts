import 'server-only'

import { NextRequest, NextResponse } from 'next/server'
import { verifySession } from '@/lib/auth-helpers'
import { getPremiumStatus } from '@/lib/entitlements'

/**
 * Answer for the old cancel and resume calls (PAY-07). Premium is a prepaid pass with no automatic
 * renewal, so there is nothing to cancel or resume. Older app versions still call these, so they
 * keep answering 200 with the same shape, change nothing, and say so.
 */
export async function passHasNothingToChange(req: NextRequest) {
  const userId = await verifySession(req)
  if (!userId) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  const premium = await getPremiumStatus(userId)
  const until = premium.isPremium && premium.subscriptionEndsAt ? premium.subscriptionEndsAt : null
  return NextResponse.json({
    success: true,
    message: until
      ? `Premium passes do not renew, so there is nothing to cancel. Premium stays on until ${until.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })}.`
      : 'Premium passes do not renew, so there is nothing to cancel.',
    data: { accessUntil: until?.toISOString() ?? null, renews: false },
  })
}
