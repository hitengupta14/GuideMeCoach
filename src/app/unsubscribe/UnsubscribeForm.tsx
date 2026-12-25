'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Button, Notice } from '@/components/ui'
import { csrfFetch } from '@/lib/csrf-client'

export function UnsubscribeForm({ userId, token }: { userId: string; token: string }) {
  const [state, setState] = useState<'idle' | 'saving' | 'done' | 'error'>('idle')
  const [error, setError] = useState('')

  if (!userId || !token) {
    return (
      <Notice tone="caution">
        This link is missing a part. Open it again from the email, or turn off news emails in{' '}
        <Link href="/settings" className="underline">settings</Link>.
      </Notice>
    )
  }

  if (state === 'done') {
    return (
      <div className="space-y-4" role="status">
        <p className="text-fg">News emails are off. You will still get emails about your account and payments.</p>
        <p className="text-muted">
          You can turn them back on in <Link href="/settings" className="underline">settings</Link>.
        </p>
      </div>
    )
  }

  const submit = async () => {
    setState('saving')
    const res = await csrfFetch('/api/email/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ u: userId, t: token }),
    }).catch(() => null)
    const body = await res?.json().catch(() => null)
    if (res?.ok) return setState('done')
    setError(body?.error ?? 'Could not save that. Check your connection and try again.')
    setState('error')
  }

  return (
    <div className="space-y-4">
      <p className="text-muted">
        Stop occasional emails about new features and offers. Emails about your account and payments still arrive.
      </p>
      {state === 'error' && <Notice tone="danger">{error}</Notice>}
      <Button onClick={submit} loading={state === 'saving'} size="lg" className="w-full">
        Stop news emails
      </Button>
    </div>
  )
}
