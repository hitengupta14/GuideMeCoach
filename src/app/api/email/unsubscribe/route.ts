/**
 * Turns off news emails from a campaign link, without signing in (ADM-01).
 *
 * The unsubscribe page posts here with the link's u and t, and mail apps post here directly for
 * one-click unsubscribe (RFC 8058: the List-Unsubscribe header points at this URL with the same
 * query). The token is an HMAC of the person's id, so a link only works for the person it was
 * sent to. Only news emails stop; account and payment emails still go out.
 */

import { NextRequest, NextResponse } from 'next/server'
import { unsubscribeFromNews, verifyUnsubscribeToken } from '@/lib/email-campaigns'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request: NextRequest) {
  const params = request.nextUrl.searchParams
  let userId = params.get('u') ?? ''
  let token = params.get('t') ?? ''
  if ((!userId || !token) && request.headers.get('content-type')?.includes('application/json')) {
    const body = (await request.json().catch(() => null)) as { u?: unknown; t?: unknown } | null
    userId = typeof body?.u === 'string' ? body.u : ''
    token = typeof body?.t === 'string' ? body.t : ''
  }

  if (!UUID.test(userId) || !token || !verifyUnsubscribeToken(userId, token)) {
    return NextResponse.json({ success: false, error: 'This unsubscribe link is not valid. Turn off news emails in settings instead.' }, { status: 400 })
  }
  if (!(await unsubscribeFromNews(userId))) {
    return NextResponse.json({ success: false, error: 'This account no longer exists.' }, { status: 404 })
  }
  return NextResponse.json({ success: true, data: { marketingEmails: false } })
}
