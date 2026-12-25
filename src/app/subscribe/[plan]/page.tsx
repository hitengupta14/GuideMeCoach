'use client'

import { useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Script from 'next/script'
import { useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useSession } from '@/hooks/useSession'
import { usePlans } from '@/hooks/usePlans'
import { useAPIError } from '@/hooks/useAPIError'
import { apiWrapper } from '@/lib/api-wrapper'
import { AI_FEATURE_LIMITS } from '@/lib/ai-quota-limits'
import { isPlanType } from '@/lib/plans'
import { Button, ButtonLink, ErrorState, Notice, Panel, Skeleton } from '@/components/ui'

declare global {
  interface Window {
    Razorpay: any
  }
}

const paid = AI_FEATURE_LIMITS.paid
const INCLUDED = [
  `${paid.planner} AI workout plans a month`,
  `${paid.chat} messages a month with the AI coach`,
  `${paid.insights} AI progress reviews a month`,
  `${paid.edits} AI plan changes a month`,
  'Everything in Free',
]

/**
 * Checkout for one prepaid pass. The price comes from the server (PAY-08) and is the amount
 * Razorpay charges; access is granted on the server after the payment is captured.
 */
export default function SubscribePage() {
  const router = useRouter()
  const params = useParams<{ plan: string | string[] }>()
  const { user, isLoading: isSessionLoading } = useSession({ required: true })
  const plansQuery = usePlans()
  const { handleError, handleSuccess, handleLoading, dismissToast } = useAPIError()

  const planParam = Array.isArray(params.plan) ? params.plan[0] : params.plan
  const planType = isPlanType(planParam) ? planParam : 'premium'
  const offer = plansQuery.data?.plans.find((p) => p.type === planType)

  const queryClient = useQueryClient()
  const [isProcessing, setIsProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [paidNotice, setPaidNotice] = useState(false)

  const waitForPremium = async (timeoutMs = 20000) => {
    const start = Date.now()
    while (Date.now() - start < timeoutMs) {
      try {
        const res = await fetch('/api/v1/subscription/status', { credentials: 'include' })
        if (res.ok && (await res.json())?.data?.isPremium) return true
      } catch {
        // Keep waiting through a brief network problem.
      }
      await new Promise((r) => setTimeout(r, 1500))
    }
    return false
  }

  const handlePay = async () => {
    if (!user?.id) return
    const toastId = handleLoading('Preparing payment…')
    setIsProcessing(true)
    setError(null)

    try {
      const { data: orderData, error: orderError } = await apiWrapper.post<any>('/api/v1/subscription/create', { planType })
      dismissToast(toastId)
      if (orderError) {
        await handleError(orderError)
        setIsProcessing(false)
        return
      }
      const order = orderData.data
      if (typeof window === 'undefined' || !window.Razorpay) throw new Error('The payment window did not load. Reload the page and try again.')

      const razorpay = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: 'GuideMeCoach',
        description: order.plan.name,
        image: `${window.location.origin}/brand/guidemecoach-mark.png`,
        order_id: order.orderId,
        prefill: { name: order.userDetails.name, email: order.userDetails.email },
        theme: { color: '#FFB224' },
        handler: async (response: any) => {
          const verifyToastId = handleLoading('Confirming payment…')
          const { error: verifyError } = await apiWrapper.post<any>('/api/v1/subscription/verify', {
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          })
          dismissToast(verifyToastId)
          if (verifyError) {
            await handleError(verifyError)
            setIsProcessing(false)
            return
          }
          setPaidNotice(true)
          if (await waitForPremium()) handleSuccess('Premium is on.')
          // Premium changes quotas, status and what Today offers: refetch every cached query so
          // no screen shows the free state after paying (PERF-03).
          await queryClient.invalidateQueries()
          router.push('/pricing?from=payment')
        },
        modal: {
          ondismiss: () => {
            setIsProcessing(false)
            setError('Payment cancelled. Nothing was charged.')
          },
        },
      })
      razorpay.on('payment.failed', (response: any) => {
        setError(`Payment failed: ${response.error.description}`)
        setIsProcessing(false)
      })
      razorpay.open()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.')
      setIsProcessing(false)
    }
  }

  if (isSessionLoading || plansQuery.isLoading) {
    return (
      <div className="mx-auto max-w-reading space-y-6 px-4 py-10" aria-busy="true">
        <span className="sr-only">Loading checkout</span>
        <Skeleton className="h-11 w-64" />
        <Skeleton className="h-80" />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-reading space-y-6 px-4 py-10">
      <header>
        <h1 className="font-display text-display text-fg">{offer?.name ?? 'Premium'}</h1>
        <p className="mt-2 text-lg text-muted">One payment. Nothing renews.</p>
      </header>

      {paidNotice && (
        <Notice tone="success" title="Payment received" live>
          <p>Turning Premium on. This usually takes a few seconds.</p>
        </Notice>
      )}
      {error && (
        <Notice tone="danger" title="Not paid" live>
          <p>{error}</p>
        </Notice>
      )}

      {!offer ? (
        <ErrorState title="Prices could not be loaded" onRetry={() => plansQuery.refetch()} retrying={plansQuery.isFetching}>
          <p>Check your connection and try again.</p>
        </ErrorState>
      ) : (
        <Panel>
          <p className="flex items-baseline gap-2">
            <span className="font-display text-metric tabular text-fg">{offer.price}</span>
            <span className="text-muted">for {offer.months === 12 ? 'one year' : 'one month'}</span>
          </p>
          {offer.saving && <p className="mt-1 text-sm font-semibold text-action">{offer.saving}</p>}
          <p className="mt-2 text-sm text-muted">{plansQuery.data?.reason}</p>

          <ul className="mt-6 space-y-3 border-t border-line pt-6">
            {INCLUDED.map((item) => (
              <li key={item} className="flex items-start gap-3 text-fg">
                <Check className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>

          <div className="mt-6 space-y-3">
            <Button fullWidth size="lg" onClick={handlePay} loading={isProcessing}>
              Pay {offer.price}
            </Button>
            <p className="text-sm text-muted">
              If you already have Premium, this pass starts when the current one ends, so you lose no days. We email you before
              it ends. {plansQuery.data?.refundPolicy}
            </p>
          </div>
        </Panel>
      )}

      <ButtonLink href="/pricing" variant="quiet">
        Compare passes
      </ButtonLink>

      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />
    </div>
  )
}
