# Alerts and who owns them

What can go wrong in production, how it shows up, and who acts on it. Names are left for the owner to fill in: one person can hold several roles.

| Role | Person |
|---|---|
| On call (site down, errors) | _to assign_ |
| Payments (Razorpay, refunds) | _to assign_ |
| Support inbox (support@guidemecoach.com) | _to assign_ |
| Store accounts (Apple, Google, EAS) | _to assign_ |

## Signals that exist today

| Signal | Where it shows | Owner | First step |
|---|---|---|---|
| Server and browser errors | Sentry, once `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN` are set. Personal and health data is removed first. | On call | Open the issue; check whether it started with a deploy. |
| Phone app errors | `/api/v1/client-errors`, logged by the server, so in Sentry too | On call | As above, plus the app version in the report. |
| "Payments need attention" | Sentry error from the daily `/api/cron/payment-reconciliation` (05:00 UTC) | Payments | Run the query in [DEPLOYMENT.md](../DEPLOYMENT.md#payments-that-need-attention). |
| "Razorpay webhook needs attention" or "failed" | Sentry error from `/api/webhooks/razorpay` | Payments | A failed one is retried by Razorpay. One that needs attention is in `payment_webhook_events`. |
| A daily job did not run | Vercel → Cron Jobs shows each run. A job without `CRON_SECRET` logs "CRON_SECRET is not set" | On call | Check `CRON_SECRET` in Vercel, then the job's log. |
| Site up | `GET /api/health` returns `{"status":"ok"}` | On call | Not watched yet: see below. |
| Campaign "Failed" or "Some failed" | Admin → Email campaigns | Support | Retry failed sends from the campaign. Check Resend if many failed. |

## Not set up yet

These need an account or a setting only the owner can add:

1. **Uptime check.** Point a free uptime monitor at `https://guidemecoach.com/api/health` every 5 minutes and have it email on call.
2. **Sentry alert rules.** Have new issues, and any issue whose title starts with "Payments need attention" or "Razorpay webhook", email the right owner.
3. **Razorpay email alerts** for disputes and failed settlements, to the payments owner.
4. **Supabase usage alerts** for database size and connections.
5. **A cron failure alert.** Vercel Hobby shows runs but does not alert. Until then, check Cron Jobs once a week.

## When something breaks

1. Check Sentry and Vercel's latest deployment. If the problem started with a deploy, promote the previous deployment (Vercel → Deployments → Promote). The schema can stay; older code ignores new columns and tables. See [Rolling back](../DEPLOYMENT.md#rolling-back).
2. For anything that touches data, take `npm run db:backup` before changing it.
3. To stop new activity during a fix, turn on maintenance mode (Admin → Settings). Admins, sign-in, webhooks and jobs keep working.
4. Write down what happened and what was changed in the audit log or the support inbox thread.
