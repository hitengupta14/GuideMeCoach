'use client'

import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Dialog, ErrorState, Field, Notice, Skeleton, StatusPill, TextInput, Textarea } from '@/components/ui'
import { csrfFetch } from '@/lib/csrf-client'
import { formatMoney, PLAN_DETAILS, isPlanType } from '@/lib/plans'

type Totals = { currency: string; payments: number; grossMinor: number; refundsMinor: number; disputesLostMinor: number; netMinor: number }
type Payment = {
  id: string
  createdAt: string
  status: string
  amountMinor: number
  refundedMinor: number
  currency: string
  razorpayPaymentId: string | null
  email: string | null
  name: string | null
  planType: string | null
  error: string | null
}
type BillingData = {
  period: { from: string; to: string; timeZone: string }
  summary: {
    totals: Totals[]
    failedPayments: number
    payingPeople: number
    firstTimeBuyers: number
    signups: number
    signupsWhoBought: number
    passes: { paidActive: number; grantedActive: number; endingIn7Days: number }
  }
  payments: Payment[]
}

const STATUS: Record<string, { label: string; tone: 'success' | 'caution' | 'danger' | 'neutral' }> = {
  succeeded: { label: 'Paid', tone: 'success' },
  partially_refunded: { label: 'Partly refunded', tone: 'caution' },
  refunded: { label: 'Refunded', tone: 'neutral' },
  disputed: { label: 'Disputed', tone: 'danger' },
  dispute_lost: { label: 'Dispute lost', tone: 'danger' },
  failed: { label: 'Failed', tone: 'neutral' },
}

const istDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d)
const shortDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })

function presetRange(days: number) {
  const to = new Date()
  return { from: istDay(new Date(to.getTime() - (days - 1) * 86_400_000)), to: istDay(to) }
}

/** Revenue, refunds and passes for a chosen period, from payments (ADM-03). */
export default function BillingOverview() {
  const [range, setRange] = useState(() => presetRange(30))
  const [refunding, setRefunding] = useState<Payment | null>(null)
  const queryClient = useQueryClient()

  const query = useQuery({
    queryKey: ['admin-billing', range.from, range.to],
    queryFn: async (): Promise<BillingData> => {
      const res = await fetch(`/api/admin/billing?from=${range.from}&to=${range.to}`, { credentials: 'include' })
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Billing did not load')
      return (await res.json()).data
    },
  })
  const data = query.data
  const s = data?.summary

  return (
    <div className="space-y-6">
      <section aria-labelledby="period-title" className="rounded-panel bg-surface p-5">
        <h2 id="period-title" className="font-display text-heading text-fg">
          Period
        </h2>
        <p className="mt-1 text-sm text-muted">Whole days in India time, both days included. Payments count on the day they were captured; refunds on the day Razorpay processed them.</p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <Field label="From" className="w-40">
            <TextInput type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))} />
          </Field>
          <Field label="To" className="w-40">
            <TextInput type="date" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))} />
          </Field>
          {[7, 30, 90].map((days) => (
            <Button key={days} variant="secondary" onClick={() => setRange(presetRange(days))}>
              Last {days} days
            </Button>
          ))}
        </div>
      </section>

      {query.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : query.isError || !data || !s ? (
        <ErrorState onRetry={() => query.refetch()} retrying={query.isFetching}>
          <p>{(query.error as Error)?.message ?? 'Billing did not load.'}</p>
        </ErrorState>
      ) : (
        <>
          <section aria-labelledby="revenue-title" className="space-y-3">
            <h2 id="revenue-title" className="font-display text-heading text-fg">
              Revenue
            </h2>
            {s.totals.length === 0 ? (
              <p className="text-muted">No payments in this period.</p>
            ) : (
              s.totals.map((t) => (
                <dl key={t.currency} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Figure label={`Taken (${t.currency})`} value={formatMoney(t.grossMinor, t.currency)} note={`${t.payments} payment${t.payments === 1 ? '' : 's'}`} />
                  <Figure label="Refunded" value={formatMoney(t.refundsMinor, t.currency)} />
                  <Figure label="Lost to disputes" value={formatMoney(t.disputesLostMinor, t.currency)} />
                  <Figure label="Net" value={formatMoney(t.netMinor, t.currency)} strong />
                </dl>
              ))
            )}
            <p className="text-sm text-muted">Each currency is shown on its own; rupees and dollars are never added together.</p>
          </section>

          <section aria-labelledby="people-title" className="space-y-3">
            <h2 id="people-title" className="font-display text-heading text-fg">
              People
            </h2>
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Figure label="People who paid" value={String(s.payingPeople)} note={`${s.firstTimeBuyers} for the first time`} />
              <Figure
                label="New accounts"
                value={String(s.signups)}
                note={`${s.signupsWhoBought} of them paid${s.signups ? ` (${Math.round((s.signupsWhoBought / s.signups) * 100)}%)` : ''}`}
              />
              <Figure label="Failed payments" value={String(s.failedPayments)} note="Not charged" />
              <Figure
                label="Paid Premium now"
                value={String(s.passes.paidActive)}
                note={`${s.passes.endingIn7Days} end within 7 days; ${s.passes.grantedActive} free grants not counted`}
              />
            </dl>
          </section>

          <section aria-labelledby="payments-title" className="rounded-panel bg-surface p-5">
            <h2 id="payments-title" className="font-display text-heading text-fg">
              Payments in this period
            </h2>
            {data.payments.length === 0 ? (
              <p className="mt-3 text-muted">None.</p>
            ) : (
              <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Table, scrolls sideways">
                <table className="w-full min-w-[40rem] text-left text-sm">
                  <thead className="text-muted">
                    <tr className="border-b border-line">
                      <th scope="col" className="py-2 pr-4 font-semibold">When</th>
                      <th scope="col" className="py-2 pr-4 font-semibold">Person</th>
                      <th scope="col" className="py-2 pr-4 font-semibold">Pass</th>
                      <th scope="col" className="py-2 pr-4 font-semibold">Amount</th>
                      <th scope="col" className="py-2 pr-4 font-semibold">Status</th>
                      <th scope="col" className="py-2 font-semibold"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.payments.map((p) => {
                      const status = STATUS[p.status] ?? { label: p.status, tone: 'neutral' as const }
                      const refundable = (p.status === 'succeeded' || p.status === 'partially_refunded') && p.refundedMinor < p.amountMinor
                      return (
                        <tr key={p.id} className="border-b border-line align-top text-fg">
                          <td className="py-3 pr-4 tabular">{shortDate.format(new Date(p.createdAt))}</td>
                          <td className="py-3 pr-4">
                            <span className="block">{p.name ?? '—'}</span>
                            <span className="block text-muted">{p.email ?? 'Deleted account'}</span>
                          </td>
                          <td className="py-3 pr-4">{isPlanType(p.planType) ? PLAN_DETAILS[p.planType].name : '—'}</td>
                          <td className="py-3 pr-4 tabular">
                            {formatMoney(p.amountMinor, p.currency)}
                            {p.refundedMinor > 0 && <span className="block text-muted">{formatMoney(p.refundedMinor, p.currency)} refunded</span>}
                          </td>
                          <td className="py-3 pr-4">
                            <StatusPill tone={status.tone}>{status.label}</StatusPill>
                            {p.error && <span className="mt-1 block text-muted">{p.error}</span>}
                          </td>
                          <td className="py-3 text-right">
                            {refundable && (
                              <Button variant="secondary" onClick={() => setRefunding(p)}>
                                Refund
                              </Button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {refunding && (
        <RefundDialog
          payment={refunding}
          onClose={() => setRefunding(null)}
          onDone={() => {
            setRefunding(null)
            queryClient.invalidateQueries({ queryKey: ['admin-billing'] })
          }}
        />
      )}
    </div>
  )
}

function Figure({ label, value, note, strong }: { label: string; value: string; note?: string; strong?: boolean }) {
  return (
    <div className="rounded-panel bg-surface p-5">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={strong ? 'mt-1 font-display text-metric tabular text-fg' : 'mt-1 font-display text-title tabular text-fg'}>{value}</dd>
      {note && <dd className="mt-1 text-sm text-muted">{note}</dd>}
    </div>
  )
}

function RefundDialog({ payment, onClose, onDone }: { payment: Payment; onClose: () => void; onDone: () => void }) {
  const left = payment.amountMinor - payment.refundedMinor
  const [amount, setAmount] = useState((left / 100).toFixed(2))
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const minor = Math.round(Number(amount) * 100)
  const valid = Number.isFinite(minor) && minor > 0 && minor <= left && reason.trim().length >= 3

  const submit = async () => {
    setSending(true)
    setError(null)
    const res = await csrfFetch(`/api/admin/payments/${payment.id}/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amountMinor: minor, reason: reason.trim() }),
    })
    const body = await res.json().catch(() => null)
    setSending(false)
    if (!res.ok) {
      setError(body?.error ?? 'The refund was not started.')
      return
    }
    onDone()
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Refund this payment"
      description={`${payment.email ?? 'This person'} paid ${formatMoney(payment.amountMinor, payment.currency)}. Up to ${formatMoney(left, payment.currency)} can be refunded.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Keep payment
          </Button>
          <Button variant="danger" onClick={submit} disabled={!valid} loading={sending}>
            Refund {Number.isFinite(minor) && minor > 0 ? formatMoney(minor, payment.currency) : ''}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label={`Amount (${payment.currency})`} hint="A full refund ends the Premium time this payment bought. A partial refund keeps it.">
          <TextInput type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Reason" hint="Saved with the refund and in the admin log.">
          <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <Notice tone="info">
          <p>Razorpay processes the refund. It is counted, and access changes, when Razorpay confirms it, usually within minutes.</p>
        </Notice>
        {error && (
          <Notice tone="danger" title="Not refunded" live>
            <p>{error}</p>
          </Notice>
        )}
      </div>
    </Dialog>
  )
}
