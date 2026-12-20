# Deploying a release

Apply database migrations **before** the new code goes live. The Stage 1 code needs the `payment_orders` and `payment_webhook_events` tables: without them, checkout fails and webhooks return an error until the tables exist.

The Stage 1 migration is safe to run while the previous version is still live.

## First deployment of Stage 1

1. Back up the production database. Restore the backup somewhere else to prove that it works.
2. On that restored copy, run:

   ```bash
   DATABASE_URL="<copy>" npm run db:migrate -- --adopt
   ```

   `--adopt` is for a database that was built with `db:push`. It checks that every expected table and column exists, records the baseline, then applies newer migrations. If something is missing, it lists it and changes nothing.
3. If that succeeds, choose a quiet time and run the same command on production. Changing the weight and effort columns rewrites `workout_logs` and `workout_sets` and blocks them while it runs. Time it on the copy first.
4. In the Razorpay dashboard, point the webhook at `/api/webhooks/razorpay` and enable `payment.captured`, `order.paid`, `payment.authorized` and `payment.failed`.
5. Deploy the code.
6. Make one Razorpay test-mode purchase. Check that Premium turns on, and that `payment_webhook_events` shows the event as `processed`.

## Later deployments

```bash
DATABASE_URL="<production>" npm run db:migrate
```

## Changing the schema

1. Edit `src/db/schema.ts` or `src/db/schema-mobile.ts`.
2. Run `npm run db:generate` and review the new file in `migrations/`.
3. Commit both. CI fails if the schema and migrations do not match.

`npm run db:push` is only for throwaway local databases. The old `drizzle/` folder is incomplete and kept for reference; do not run it.

## Payments that need attention

The job at `/api/cron/payment-reconciliation` runs daily. It activates captured payments that were missed in the last 7 days and reports an error if any webhook still needs a person. To see them:

```sql
select event_type, status, reason, razorpay_order_id, razorpay_payment_id, received_at
from payment_webhook_events
where status in ('failed', 'rejected')
order by received_at desc;
```

## Rolling back

Redeploy the previous version. The new tables can stay, because older code ignores them. **Do not change the weight columns back to whole numbers**: that would round weights people have already saved.

After a rollback, set logging with decimals still works, because the column accepts them.

## Plans for people with health conditions

Generated plans are paused for anyone who reports a condition, injury or pain. To lift this, a qualified professional must first review the exercises, and each reviewed exercise needs its `medical_flags` filled in. Then set `MEDICAL_PLANS_ENABLED=true`. Exercises without review data are still left out.

## Error monitoring

Set `SENTRY_DSN` (server) and `NEXT_PUBLIC_SENTRY_DSN` (browser). Add `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` for readable stack traces. Personal and health data is removed before an error is sent.
