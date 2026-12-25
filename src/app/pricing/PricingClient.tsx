'use client'

import { useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Check } from 'lucide-react'
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus'
import { useSession } from '@/hooks/useSession'
import { usePlans } from '@/hooks/usePlans'
import { formatMoney, REFUND_POLICY } from '@/lib/plans'
import { AI_FEATURE_LIMITS } from '@/lib/ai-quota-limits'
import { Button, ButtonLink, Notice, Skeleton, StatusPill } from '@/components/ui'
import { cn } from '@/lib/cn'

const paid = AI_FEATURE_LIMITS.paid
// What Premium gives, taken from the limits the server enforces (lib/ai-quota-limits.ts).
const PREMIUM_FEATURES = [
  `${paid.planner} AI workout plans a month`,
  `${paid.chat} messages a month with the AI coach`,
  `${paid.insights} AI progress reviews a month`,
  `${paid.edits} AI plan changes a month`,
  'Everything in Free',
]

const FREE_PLAN = {
  id: 'free',
  name: 'Free',
  description: 'The exercise library and your own training log.',
  features: ['Browse the exercise library, with instructions', 'Build and log your own workouts', 'Track your progress'],
  cta: 'Get started',
}

const PASS_COPY = {
  premium: { description: 'AI planning and coaching for one month.', cta: 'Get Premium for a month' },
  'premium-yearly': { description: 'The same as monthly, for 12 months.', cta: 'Get Premium for a year' },
} as const

const FAQ = [
  {
    q: 'Will I be charged again?',
    a: 'No. You pay once for one month or one year, and Premium ends on that date. We never charge you again automatically.',
  },
  { q: 'Do you offer refunds?', a: `Yes. ${REFUND_POLICY}` },
  {
    q: 'Can I change plans?',
    a: 'Yes. If you buy another plan while Premium is active, it starts when the current one ends, so you never lose days.',
  },
  {
    q: 'Is there a free trial?',
    a: 'No. Premium starts as soon as the payment is confirmed. You can use the free plan for as long as you like.',
  },
]

function PricingContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user, isLoading } = useSession({ required: false })
  const { subscriptionStatus, isPremium, refetch } = useSubscriptionStatus()
  const plansQuery = usePlans()

  // Refetch subscription status when the page comes back into focus (for example after paying in another tab).
  useEffect(() => {
    const handleFocus = () => refetch()
    window.addEventListener('focus', handleFocus)
    return () => window.removeEventListener('focus', handleFocus)
  }, [refetch])

  useEffect(() => {
    if (searchParams?.get('from') === 'payment') refetch()
  }, [searchParams, refetch])

  if (isLoading || plansQuery.isLoading) return <PricingSkeleton />
  const offers = plansQuery.data

  const planLabel = subscriptionStatus?.planType === 'premium-yearly' ? 'Premium for a year' : 'Premium for a month'

  return (
    <div className="mx-auto max-w-content space-y-10 px-4 py-10">
      <header className="max-w-reading">
        <h1 className="font-display text-display text-fg">{isPremium && !subscriptionStatus?.isAdmin ? 'Your Premium' : 'Premium'}</h1>
        <p className="mt-3 text-lg text-muted">
          {isPremium
            ? subscriptionStatus?.message
            : 'AI workout plans and an AI coach on top of everything in Free. Pay once; nothing renews.'}
        </p>
      </header>

      {isPremium && subscriptionStatus?.isAdmin ? (
        <Notice tone="success" title="Admin account">
          <p>Every feature is open to you without a pass, and nothing is charged.</p>
        </Notice>
      ) : isPremium && subscriptionStatus && (
        <Notice tone="success" title={`${planLabel} is active`}>
          {subscriptionStatus.daysRemaining > 0 && (
            <p>
              Ends in {subscriptionStatus.daysRemaining} day{subscriptionStatus.daysRemaining !== 1 ? 's' : ''}.
            </p>
          )}
          {subscriptionStatus.pendingPlanType && (
            <p className="mt-1">
              {subscriptionStatus.pendingPlanType === 'premium-yearly' ? 'Your yearly plan' : 'Your monthly plan'} starts when this one ends.
            </p>
          )}
          <p className="mt-1">This was a one-time payment. You won’t be charged again, and Premium ends on its own.</p>
        </Notice>
      )}

      {!user && (
        <div className="flex flex-col gap-4 rounded-panel bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-fg">
            <span className="font-semibold">You need a free account to upgrade.</span>{' '}
            <span className="text-muted">You can compare plans without one.</span>
          </p>
          <div className="flex shrink-0 gap-3">
            <ButtonLink href="/auth/signup?redirect=/pricing">Create account</ButtonLink>
            <ButtonLink href="/auth/login?redirect=/pricing" variant="secondary">
              Log in
            </ButtonLink>
          </div>
        </div>
      )}

      {offers ? (
        <p className="max-w-reading text-muted">
          {offers.reason} The price shown is the price you pay.
        </p>
      ) : (
        <Notice tone="danger" title="Prices could not be loaded">
          <p>Check your connection and reload the page.</p>
        </Notice>
      )}

      <ul className="grid gap-4 md:grid-cols-3" aria-label="Plans">
        {[
          { ...FREE_PLAN, price: offers ? formatMoney(0, offers.currency) : '', period: '', saving: null as string | null },
          ...(offers?.plans ?? []).map((offer) => ({
            id: offer.type,
            name: offer.name,
            description: PASS_COPY[offer.type].description,
            features: PREMIUM_FEATURES,
            cta: PASS_COPY[offer.type].cta,
            price: offer.price,
            period: 'one payment',
            saving: offer.saving,
          })),
        ].map((plan) => {
          const isCurrentPlan = isPremium && subscriptionStatus?.planType === plan.id
          const hasPendingPlan = Boolean(subscriptionStatus?.pendingPlanType)
          const isPendingPlan = hasPendingPlan && subscriptionStatus?.pendingPlanType === plan.id
          const isLoggedIn = Boolean(user)
          // A plan can be bought while Premium is active only if it is not the current one and nothing is queued.
          const canChangeToPlan = isPremium && !isCurrentPlan && !hasPendingPlan && plan.id !== 'free'
          const isYearly = plan.id === 'premium-yearly'

          return (
            <li
              key={plan.id}
              className={cn(
                'flex flex-col rounded-panel bg-surface p-6',
                isCurrentPlan ? 'border-2 border-success' : isPendingPlan ? 'border-2 border-caution' : 'border border-line'
              )}
            >
              <div className="flex min-h-7 flex-wrap items-center gap-2">
                <h2 className="font-display text-heading text-fg">{plan.name}</h2>
                {isCurrentPlan && <StatusPill tone="success">Current plan</StatusPill>}
                {isPendingPlan && <StatusPill tone="caution">Starts later</StatusPill>}
              </div>
              <p className="mt-1 text-muted">{plan.description}</p>

              <p className="mt-6 flex items-baseline gap-2">
                <span className="font-display text-metric tabular text-fg">{plan.price}</span>
                {plan.period && <span className="text-muted">{plan.period}</span>}
              </p>
              {plan.saving && <p className="mt-1 text-sm font-semibold text-action">{plan.saving}</p>}

              <div className="mt-6">
                {isCurrentPlan ? (
                  <Button variant="secondary" fullWidth disabled>
                    Your current plan
                  </Button>
                ) : isPendingPlan ? (
                  <>
                    <Button variant="secondary" fullWidth disabled>
                      Starts when your current plan ends
                    </Button>
                    <p className="mt-2 text-sm text-muted">
                      On{' '}
                      {subscriptionStatus?.pendingPlanStartsAt
                        ? new Date(subscriptionStatus.pendingPlanStartsAt).toLocaleDateString()
                        : 'the day your current plan ends'}
                    </p>
                  </>
                ) : hasPendingPlan ? (
                  <>
                    <Button variant="secondary" fullWidth disabled>
                      Not available now
                    </Button>
                    <p className="mt-2 text-sm text-muted">You already have a plan waiting to start.</p>
                  </>
                ) : canChangeToPlan ? (
                  <>
                    <Button fullWidth onClick={() => router.push(`/subscribe/${plan.id}`)}>
                      Buy {isYearly ? 'a year' : 'a month'} to follow
                    </Button>
                    <p className="mt-2 text-sm text-muted">Starts when your current plan ends.</p>
                  </>
                ) : plan.id === 'free' ? (
                  <Button
                    variant="secondary"
                    fullWidth
                    onClick={() => router.push(isLoggedIn ? '/today' : '/auth/signup?redirect=/today')}
                  >
                    {isLoggedIn ? (isPremium ? 'Included in Premium' : 'Your current plan') : plan.cta}
                  </Button>
                ) : (
                  <Button
                    fullWidth
                    variant={isYearly ? 'primary' : 'secondary'}
                    onClick={() =>
                      router.push(
                        isLoggedIn ? `/subscribe/${plan.id}` : `/auth/signup?redirect=${encodeURIComponent(`/subscribe/${plan.id}`)}`
                      )
                    }
                  >
                    {plan.cta}
                  </Button>
                )}
              </div>

              <ul className="mt-6 space-y-3 border-t border-line pt-6">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-3 text-fg">
                    <Check className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
                    {feature}
                  </li>
                ))}
              </ul>
            </li>
          )
        })}
      </ul>

      <section aria-labelledby="faq-title" className="max-w-reading">
        <h2 id="faq-title" className="font-display text-title text-fg">
          Questions
        </h2>
        <dl className="mt-6 space-y-6">
          {FAQ.map((item) => (
            <div key={item.q}>
              <dt className="font-semibold text-fg">{item.q}</dt>
              <dd className="mt-1 text-muted">{item.a}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-8 text-muted">
          Anything else? Email{' '}
          <a href="mailto:support@guidemecoach.com" className="font-semibold text-action underline underline-offset-4">
            support@guidemecoach.com
          </a>
          .
        </p>
      </section>
    </div>
  )
}

function PricingSkeleton() {
  return (
    <div className="mx-auto max-w-content space-y-8 px-4 py-10" aria-busy="true">
      <span className="sr-only">Loading prices</span>
      <Skeleton className="h-11 w-56" />
      <Skeleton className="h-6 w-full max-w-reading" />
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-96" />
        ))}
      </div>
    </div>
  )
}

export default function PricingClient() {
  return (
    <Suspense fallback={<PricingSkeleton />}>
      <PricingContent />
    </Suspense>
  )
}
