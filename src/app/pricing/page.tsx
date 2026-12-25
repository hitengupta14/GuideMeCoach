import { headers } from 'next/headers'
import { Prefetched } from '@/components/Prefetched'
import { plansFor } from '@/lib/plan-offers'
import { detectCountryFromRequest } from '@/lib/request-country'
import { sessionUserId } from '@/lib/session-user'
import PricingClient from './PricingClient'

/** The prices arrive with the page (PERF-04); PricingClient is the page itself. */
export default async function PricingPage() {
  const country = detectCountryFromRequest({ headers: await headers() })
  return (
    <Prefetched queries={[{ queryKey: ['subscription-plans'], load: async () => plansFor(await sessionUserId(), country) }]}>
      <PricingClient />
    </Prefetched>
  )
}
