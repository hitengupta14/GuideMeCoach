import { and, eq, gt, isNull, lte, or } from 'drizzle-orm'
import { db } from '@/db'
import { entitlements, users } from '@/db/schema'
import BillingOverview from '@/components/admin/BillingOverview'
import SubscriptionManagementTable from '@/components/admin/SubscriptionManagementTable'

/**
 * Billing: revenue for a chosen period, payments with refunds, and the people who have Premium
 * now (ADM-03). Premium comes from active entitlements, not the old users.isPremium flag.
 */
export default async function BillingPage() {
  const now = new Date()
  const premiumUsers = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      subscriptionEndsAt: entitlements.endsAt,
      status: users.status,
      createdAt: users.createdAt,
      source: entitlements.source,
    })
    .from(entitlements)
    .innerJoin(users, eq(users.id, entitlements.userId))
    .where(
      and(
        eq(entitlements.feature, 'premium'),
        lte(entitlements.startsAt, now),
        or(isNull(entitlements.endsAt), gt(entitlements.endsAt, now))
      )
    )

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
          People with Premium now ({premiumUsers.length})
        </h2>
        <SubscriptionManagementTable users={premiumUsers.map((u) => ({ ...u, isPremium: true }))} />
      </section>
    </div>
  )
}
