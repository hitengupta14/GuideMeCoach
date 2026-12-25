'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Button,
  ErrorState,
  Field,
  Notice,
  PageHeader,
  Panel,
  Select,
  Skeleton,
  StatusPill,
  TextInput,
  Textarea,
  useConfirm,
} from '@/components/ui'
import { csrfFetch } from '@/lib/csrf-client'

type Segment = 'all' | 'premium' | 'inactive' | 'new_users'
type Audience = { segment: Segment; days?: number }
type Status = 'draft' | 'sending' | 'paused' | 'sent' | 'partly_sent' | 'failed' | 'cancelled'
type Action = 'start' | 'pause' | 'resume' | 'cancel' | 'retry_failed' | 'test'

type Campaign = {
  id: string
  name: string
  subject: string
  content: string
  audience: Audience
  status: Status
  recipientCount: number
  sentCount: number
  failedCount: number
  skippedCount: number
  lastError: string | null
  sentAt: string | null
  finishedAt: string | null
  createdAt: string
}

const STATUS: Record<Status, { label: string; tone: 'info' | 'success' | 'caution' | 'danger' | 'neutral' }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  sending: { label: 'Sending', tone: 'info' },
  paused: { label: 'Paused', tone: 'caution' },
  sent: { label: 'Sent', tone: 'success' },
  partly_sent: { label: 'Some failed', tone: 'caution' },
  failed: { label: 'Failed', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
}

const SEGMENTS: Record<Segment, string> = {
  all: 'Everyone',
  premium: 'People with Premium now',
  inactive: 'People with no workout in the last N days',
  new_users: 'People who joined in the last N days',
}

const needsDays = (segment: Segment) => segment === 'inactive' || segment === 'new_users'
const audienceLabel = (a: Audience) => (needsDays(a.segment) ? SEGMENTS[a.segment].replace('N', String(a.days ?? 30)) : SEGMENTS[a.segment])
const when = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

async function post(url: string, body: unknown) {
  const res = await csrfFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(data?.error || 'Something went wrong. Try again.')
  return data
}

/**
 * Email campaigns (ADM-01): write a draft, send yourself a test, then start it. Sending runs in
 * small batches while this page is open and can be paused, resumed or cancelled. People who
 * turned off news emails are never included.
 */
export default function EmailCampaignsPage() {
  const queryClient = useQueryClient()
  const confirm = useConfirm()
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const campaigns = useQuery({
    queryKey: ['admin', 'campaigns'],
    queryFn: async () => {
      const res = await fetch('/api/admin/emails/campaigns', { credentials: 'include' })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || 'Could not load campaigns')
      return data.campaigns as Campaign[]
    },
  })
  const list = campaigns.data ?? []
  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: ['admin', 'campaigns'] }), [queryClient])

  // Send the queue while the page is open, one batch at a time, for the first campaign sending.
  const sendingId = list.find((c) => c.status === 'sending')?.id
  const driving = useRef(false)
  useEffect(() => {
    if (!sendingId || driving.current) return
    driving.current = true
    let stopped = false
    void (async () => {
      try {
        while (!stopped) {
          const { campaign } = await post(`/api/admin/emails/campaigns/${sendingId}`, { action: 'send_batch' })
          queryClient.setQueryData<Campaign[]>(['admin', 'campaigns'], (old) => old?.map((c) => (c.id === campaign.id ? campaign : c)))
          if (campaign.status !== 'sending') break
        }
      } catch (e) {
        setMessage({ tone: 'danger', text: `Sending stopped: ${e instanceof Error ? e.message : 'unknown error'}. It continues when you reload this page.` })
      } finally {
        driving.current = false
        void refresh()
      }
    })()
    return () => {
      stopped = true
    }
  }, [sendingId, queryClient, refresh])

  const act = async (campaign: Campaign, action: Action) => {
    if (action === 'start') {
      const reach = await fetch(
        `/api/admin/emails/campaigns?segment=${campaign.audience.segment}${campaign.audience.days ? `&days=${campaign.audience.days}` : ''}`,
        { credentials: 'include' }
      )
        .then((r) => r.json())
        .then((d) => d.reach as number)
        .catch(() => null)
      const ok = await confirm({
        title: `Send “${campaign.name}”?`,
        body: `It goes to ${reach ?? 'everyone in'} ${reach === 1 ? 'person' : reach === null ? 'the audience' : 'people'}: ${audienceLabel(campaign.audience).toLowerCase()}, leaving out anyone who turned off news emails. You can pause it while it sends.`,
        confirmLabel: 'Start sending',
      })
      if (!ok) return
    }
    if (action === 'cancel') {
      const ok = await confirm({
        title: `Cancel “${campaign.name}”?`,
        body: 'People not emailed yet will not get it. This cannot be undone.',
        confirmLabel: 'Cancel campaign',
        cancelLabel: 'Keep it',
        danger: true,
      })
      if (!ok) return
    }
    setBusy(`${campaign.id}:${action}`)
    setMessage(null)
    try {
      const data = await post(`/api/admin/emails/campaigns/${campaign.id}`, { action })
      if (action === 'test') setMessage({ tone: 'success', text: `Test sent to ${data.testSentTo}.` })
      await refresh()
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof Error ? e.message : 'Something went wrong. Try again.' })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Email campaigns"
        description="Write a draft, send yourself a test, then start it. People who turned off news emails are always left out, and every email has a link to stop them."
      />

      {message && (
        <Notice tone={message.tone} live>
          {message.text}
        </Notice>
      )}

      <NewCampaign onSaved={refresh} />

      <Panel title="Campaigns">
        {campaigns.isLoading ? (
          <Skeleton className="h-24" />
        ) : campaigns.isError ? (
          <ErrorState title="Could not load campaigns" onRetry={() => campaigns.refetch()}>
            {campaigns.error.message}
          </ErrorState>
        ) : list.length === 0 ? (
          <p className="text-muted">No campaigns yet. Write one above.</p>
        ) : (
          <ul className="divide-y divide-line">
            {list.map((c) => (
              <CampaignRow key={c.id} campaign={c} busy={busy} onAction={(action) => act(c, action)} />
            ))}
          </ul>
        )}
      </Panel>
    </div>
  )
}

function CampaignRow({ campaign: c, busy, onAction }: { campaign: Campaign; busy: string | null; onAction: (a: Action) => void }) {
  const done = c.sentCount + c.failedCount + c.skippedCount
  const button = (action: Action, label: string, variant: 'primary' | 'secondary' | 'quiet' | 'danger' = 'secondary') => (
    <Button variant={variant} onClick={() => onAction(action)} loading={busy === `${c.id}:${action}`} disabled={busy !== null}>
      {label}
    </Button>
  )
  return (
    <li className="py-4 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-fg">{c.name}</h3>
        <StatusPill tone={STATUS[c.status].tone}>{STATUS[c.status].label}</StatusPill>
      </div>
      <p className="text-sm text-muted">
        Subject: {c.subject}
        <br />
        To: {audienceLabel(c.audience)}
        {c.sentAt ? ` · started ${when.format(new Date(c.sentAt))}` : ` · saved ${when.format(new Date(c.createdAt))}`}
      </p>
      {c.status !== 'draft' && (
        <div className="text-sm text-fg">
          {c.recipientCount > 0 && (
            <progress className="w-full max-w-md h-2 accent-[var(--color-action-fill,#ffb224)]" max={c.recipientCount} value={done} aria-label={`${done} of ${c.recipientCount} handled`} />
          )}
          <p>
            {c.sentCount} sent of {c.recipientCount}
            {c.failedCount > 0 && `, ${c.failedCount} failed`}
            {c.skippedCount > 0 && `, ${c.skippedCount} left out`}
          </p>
          {c.status === 'sending' && <p className="text-muted">Sending while this page is open. If you close it, sending carries on once a day.</p>}
        </div>
      )}
      {c.lastError && (c.status === 'partly_sent' || c.status === 'failed') && <p className="text-sm text-danger">{c.lastError}</p>}
      <div className="flex flex-wrap gap-2 pt-1">
        {c.status === 'draft' && (
          <>
            {button('start', 'Start sending', 'primary')}
            {button('test', 'Send me a test')}
          </>
        )}
        {c.status === 'sending' && button('pause', 'Pause')}
        {c.status === 'paused' && button('resume', 'Resume', 'primary')}
        {(c.status === 'partly_sent' || c.status === 'failed') && button('retry_failed', 'Retry failed emails', 'primary')}
        {(c.status === 'draft' || c.status === 'sending' || c.status === 'paused') && button('cancel', c.status === 'draft' ? 'Discard draft' : 'Cancel', 'quiet')}
      </div>
    </li>
  )
}

function NewCampaign({ onSaved }: { onSaved: () => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [subject, setSubject] = useState('')
  const [content, setContent] = useState('')
  const [segment, setSegment] = useState<Segment>('all')
  const [days, setDays] = useState(30)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const audience: Audience = needsDays(segment) ? { segment, days } : { segment }
  const reach = useQuery({
    queryKey: ['admin', 'campaign-reach', segment, needsDays(segment) ? days : null],
    enabled: open,
    queryFn: async () => {
      const res = await fetch(`/api/admin/emails/campaigns?segment=${segment}${needsDays(segment) ? `&days=${days}` : ''}`, { credentials: 'include' })
      const data = await res.json()
      return data.reach as number
    },
  })

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await post('/api/admin/emails/campaigns', { name, subject, content, audience })
      setName('')
      setSubject('')
      setContent('')
      setOpen(false)
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the draft.')
    } finally {
      setSaving(false)
    }
  }

  if (!open) {
    return <Button onClick={() => setOpen(true)}>Write a campaign</Button>
  }

  return (
    <Panel title="New campaign" description="Saved as a draft. Nothing is sent until you start it.">
      <form className="space-y-4" onSubmit={save}>
        {error && <Notice tone="danger">{error}</Notice>}
        <Field label="Name" hint="Only admins see this.">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={200} required />
        </Field>
        <Field label="Subject line">
          <TextInput value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} required />
        </Field>
        <Field label="Message" hint="Plain text. Leave a blank line between paragraphs. A link to stop news emails is added at the end.">
          <Textarea rows={8} value={content} onChange={(e) => setContent(e.target.value)} maxLength={20_000} required />
        </Field>
        <Field label="Send to">
          <Select value={segment} onChange={(e) => setSegment(e.target.value as Segment)}>
            {(Object.keys(SEGMENTS) as Segment[]).map((s) => (
              <option key={s} value={s}>
                {SEGMENTS[s]}
              </option>
            ))}
          </Select>
        </Field>
        {needsDays(segment) && (
          <Field label="Days" hint="Between 1 and 365.">
            <TextInput type="number" inputMode="numeric" min={1} max={365} value={days} onChange={(e) => setDays(Math.min(365, Math.max(1, Number.parseInt(e.target.value, 10) || 30)))} />
          </Field>
        )}
        <p className="text-sm text-muted" aria-live="polite">
          {reach.data === undefined ? 'Counting people…' : `Reaches ${reach.data} ${reach.data === 1 ? 'person' : 'people'} today, not counting anyone who turned off news emails.`}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={saving} disabled={!name.trim() || !subject.trim() || !content.trim()}>
            Save draft
          </Button>
          <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
            Close
          </Button>
        </div>
      </form>
    </Panel>
  )
}
