import Link from 'next/link'
import BillingOverview from '@/components/admin/BillingOverview'
import SubscriptionManagementTable from '@/components/admin/SubscriptionManagementTable'
import { listPremiumPeople } from '@/lib/premium-people'

/**
 * Billing: revenue for a chosen period, payments with refunds, and the people who have Premium
 * now (ADM-03). The Premium list is searched and paged on the server (PERF-02).
 */
export default async function BillingPage(props: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const { q = '', page: pageParam } = await props.searchParams
  const page = Math.max(Number.parseInt(pageParam ?? '1', 10) || 1, 1)
  const result = await listPremiumPeople({ search: q, page })
  const link = (p: number) => `/admin/subscriptions?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}#premium-people`
  const first = (page - 1) * result.pageSize + 1

  return (
    <div className="space-y-8">
      <header>
        <h1 className="font-display text-title text-fg">Billing</h1>
        <p className="mt-1 max-w-reading text-muted">
          Revenue, refunds and Premium passes, from Razorpay payments. Premium is sold as prepaid passes that do not renew.
        </p>
      </header>

      <BillingOverview />

      <section aria-labelledby="premium-people" className="space-y-3">
        <h2 id="premium-people" className="font-display text-heading text-fg">
          People with Premium now ({result.stats.totalPremiumUsers})
        </h2>
        <form method="get" action="/admin/subscriptions#premium-people" role="search" className="flex flex-wrap gap-2">
          <label htmlFor="premium-search" className="sr-only">Search by name or email</label>
          <input
            id="premium-search"
            name="q"
            defaultValue={q}
            placeholder="Search by name or email"
            className="block min-h-11 w-full max-w-sm rounded-control border border-border-strong bg-surface px-3 text-base text-fg"
          />
          <button type="submit" className="min-h-11 rounded-control border border-border-strong bg-surface px-4 font-semibold text-fg">
            Search
          </button>
        </form>
        <SubscriptionManagementTable users={result.users} />
        <nav aria-label="Premium list pages" className="flex flex-wrap items-center gap-3 text-sm text-muted">
          <span>
            {result.matching === 0 ? 'No one matches.' : `${first}–${first + result.users.length - 1} of ${result.matching}${q ? ' matching' : ''}`}
          </span>
          {page > 1 && <Link className="underline min-h-11 inline-flex items-center" href={link(page - 1)}>Previous page</Link>}
          {result.hasMore && <Link className="underline min-h-11 inline-flex items-center" href={link(page + 1)}>Next page</Link>}
        </nav>
      </section>
    </div>
  )
}
