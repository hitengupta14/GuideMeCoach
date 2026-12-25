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

## Stage 1 follow-ups and Stage 2 (migrations 0002 to 0006)

Run these on a restored copy first, as above, then on production at a quiet time.

1. **Check the database timezone first:** run `show timezone;` on production. Migration `0004_timezones` turns every date column into a timezone-aware one and reads existing values as UTC, which is what the app always wrote. If the database is not set to UTC, columns filled by the database itself (`created_at` defaults) were written in that zone instead; stop and ask before migrating.
2. `0004_timezones` and `0002_decimal_body_weight` rewrite many tables and lock each while it runs. Time them on the copy.
3. `0005_unique_rules` removes duplicate rows before adding unique rules. Medical history keeps every reported condition and restriction; AI quotas keep the highest usage. Count duplicates on the copy beforehand if you want a record.
4. `0006_ai_cache_privacy` removes chat messages and health conditions from AI cache metadata.
5. Deploy the code, then sign in on web and on the phone app to check sessions. Existing sessions keep working: refresh tokens saved before this release are still accepted until they expire.

What changes for people:

- Changing or resetting a password signs out every other device.
- A second browser tab no longer signs the person out.
- Login and signup no longer say whether an email is registered. Someone who signs up with an email that already has an account gets an email telling them so.
- Passwords are re-hashed with a stronger setting the next time each person logs in.
- The mobile app now sends `X-Client: mobile`. Versions without it still get tokens because they send no `Origin` header. Once most people have updated, that fallback can be removed in `src/lib/refresh-token.ts`.

## Bringing an existing database up to date

The server runs pending migrations during startup before it serves requests. A startup migration failure stops that server instance and prints the migration error, so fix the database or environment and restart it.

The whole run is one transaction holding a transaction-level advisory lock, so it is safe behind a transaction pooler (Supabase's port 6543) and when several instances start at once: one migrates, the others wait and then find nothing to do. If a migration fails, nothing from that run is kept. If the lock or a table stays busy for 60 seconds, the start fails with a lock timeout instead of hanging; restart once the other instance has finished.

A database built with `drizzle-kit push` has tables but no migration history. For one of those:

1. Back it up.
2. Run `npm run db:migrate -- --adopt` once with `DATABASE_URL` pointing at it. Automatic startup migration cannot safely assume an untracked database matches the baseline.
   - It first checks every existing table against the baseline, and changes nothing if one has missing columns.
   - It creates any baseline table that is entirely absent. Databases built by `push` never got `weekly_checkins`.
   - It then applies 0001 to 0008 in order.
3. Run it again: it should print only "Migrations are up to date."

For a database that already has history, step 2 is plain `npm run db:migrate`.

`0008_weight_from_current` copies `current_weight` into `weight` where `weight` is empty. The profile form saved only `current_weight`, so the planner, Progress, BMI and nutrition could not see a person's weight.

## Stage 4 (migration 0007)

`0007_session_status` adds `status` and `started_at` to `workout_sessions`. **The Stage 4 code reads `status` everywhere it counts workouts, so apply 0007 before deploying it.** Without it, Today, streaks, achievements, insights and the admin counts return errors.

- Existing sessions become `completed`, with `started_at` copied from `created_at`.
- A session with a duration of 0 and no logged exercises or sets is marked `abandoned`. These are workouts that were opened and never used, which used to count as done. They stop counting toward streaks, badges and totals, so some people's numbers may go down slightly. Count them on the restored copy first: `select count(*) from workout_sessions where duration = 0 and not exists (select 1 from workout_logs l where l.session_id = workout_sessions.id) and not exists (select 1 from workout_sets s where s.session_id = workout_sessions.id);`
- The steps to undo it are in the comments at the top of the migration file.

Pages that moved (temporary redirects, set in `next.config.js`): `/dashboard` goes to `/today`, whose panels now sit on Coach → Insights (`/ai-insights`); `/ai-features` goes to `/pricing`.

The landing page reads the exercise and muscle-group counts from the database when it is built, and again at most once an hour. If the database cannot be reached, the page leaves the numbers out instead of failing.

The phone app's offline-sync fix (WRK-03) reaches people only in a new app release. It needs no server change: the server already accepted a client session id. Older app versions keep working; their queued workouts are given a UUID on the first upload after updating.

## Stage 6 (migration 0009)

`0009_stage6_timezones_reminders_badges` only adds things, and nothing existing is changed:

- `users.timezone` (default `Asia/Kolkata`)
- `notification_preferences.reminder_hour` (default 18) and `last_reminder_on`
- `achievement_badges.slug`, with a unique constraint

The Stage 6 code reads these columns, so apply 0009 (start-up does it) before or with the deploy. Take a fresh `npm run db:backup` first. The steps to undo it are in the comments at the top of the migration file.

- Old badge rows keep working; the app adds its own rows by slug the first time someone opens Achievements. Earned old badges stay in `user_achievements`.
- `vercel.json` moves the daily reminder job to `30 12 * * *` (18:00 in India). On a plan that allows hourly cron jobs, change it to `30 * * * *` so each person gets their reminder at their chosen hour. The job sends at most one reminder per person per day either way.
- Reminders need `CRON_SECRET` set in Vercel. Without it, the job refuses every call.

## Stage 7 (migrations 0010 to 0012)

Take a fresh `npm run db:backup` first. Start-up applies the migrations. The steps to undo each one are at the top of its file.

- `0010_stage7_billing_reminders` adds `billing_reminders`.
- `0011_stage7_refunds_and_minor_units` adds `payment_adjustments` and `payments.refunded_minor`. It adds `payments.amount_minor` and fills it from the old amount columns before making it required. The old columns stay.
- `0012_stage7_campaign_queue` adds `email_campaign_recipients`, two columns on `email_campaigns`, and `notification_preferences.marketing_emails` (default on).

The Stage 7 code reads these, so apply them before or with the deploy.

In Razorpay:

- **Turn on international payments and USD** before people outside India try to pay. Until then their checkout fails with a clear message.
- **Add these webhook events** to the existing webhook:
  - `payment.failed`
  - `refund.created`, `refund.processed`, `refund.failed`
  - `payment.dispute.created`, `payment.dispute.under_review`, `payment.dispute.action_required`, `payment.dispute.won`, `payment.dispute.lost`, `payment.dispute.closed`

In Vercel:

- `vercel.json` adds a daily job at `/api/cron/email-campaigns` (04:00 UTC). It carries on campaigns left sending. Like the others, it needs `CRON_SECRET`.
- Campaign unsubscribe links use `NEXT_PUBLIC_APP_URL`. Check it is the live address.

Behaviour that changed:

- `POST /api/admin/emails/campaigns` now saves a draft. Sending is started from the campaign's own route or the admin page.
- `apiRateLimit` is no longer a setting. Stored copies drop it the next time settings are read or saved.
- Maintenance mode (Admin → Settings) takes effect within 30 seconds. Admins keep full access.

## Stage 8 (migration 0013)

Take a fresh `npm run db:backup` first. Start-up applies the migration.

- `0013_stage8_indexes` creates 28 indexes, each only if it is missing. It changes no data. The line to undo it is at the top of the file. On large tables, creating an index briefly blocks writes to that table; production tables are small today.

Behaviour that changed:

- `GET /api/workouts/sessions` and `GET /api/chat/messages` return at most the newest 50. Older phone builds that expect every row see only the newest 50. Add `?paged=1` for `{ items, hasMore, nextCursor }` and `?cursor=` for the next page.
- `GET /api/analytics/workout-history` caps `limit` at 50.
- `GET /api/admin/subscriptions` takes `q`, `page` and `pageSize`, and adds `data.pagination`.
- The root layout reads the session cookie, so pages are rendered per request. Expect one small account query on each full page load.

## Stage 9 (no migration)

The checklist for this release is [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md).

Website:

- **Wearables are off unless `ENABLE_WEARABLES` is exactly `"true"`.** Check Vercel: the old `.env.example` said `"true"`, so remove the value or set it to `"false"`. While off, the connect, connection list, data and sync routes return 404 with code `WEARABLES_UNAVAILABLE`, and `/wearables/*` pages return 404. Disconnect still works. Stored data is not touched.
- The privacy policy and terms were rewritten. Have them reviewed before the stores link to them.

Phone app:

- **New identity: `com.guidemecoach.app`**, name GuideMeCoach, link scheme `guidemecoach`. A build with this id installs as a new app, not an update of builds made with the old placeholder id. Before the first store build:
  1. Register the id in App Store Connect and Play Console, and add the App Store Connect app id to `eas.json` → `submit.production.ios`.
  2. Make Google OAuth clients for the new id (Android needs the signing certificate's SHA-1) and set `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` and `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` for the build.
  3. Run `eas credentials` so EAS sets up push notifications for the new id.
- **`EXPO_PUBLIC_INCLUDE_ADMIN`.** The production profile sets it to `"0"`, which leaves the admin screens out of the bundle. Any other value, or none, keeps them (development and preview). It is read at build time: a local export needs `--clear` after changing it.
- **The iPhone app sells nothing.** It shows Premium status only; people buy on the website or on Android.
- Settings → Delete account calls `POST /api/account/delete`, the same route the website uses.

Scripts:

- `npm run drill:restore -- <backup folder> <local Postgres URL>` restores a backup into a local database, checks every row count against the manifest, then applies and undoes migrations 0009–0013 and compares the structure. It refuses any host that is not local.
- `npm run check:load -- <server URL> [visitors] [seconds]` adds test people to the database in `DATABASE_URL`, which must be on this machine, then runs signed-in visitors against the server for a fixed time. Run it against a local production build; the numbers are for comparing releases, not a production capacity figure.
- `npm run check:large-account` times the main APIs for a large account on a local copy.

## QA pass, December 2026 (no migration)

- **Server region.** `vercel.json` now pins the functions to `bom1` (Mumbai), next to the database
  (Supabase, ap-south-1). Before this the functions ran in `iad1` (Washington, US): every query
  crossed the world twice and warm pages took 1–3 s. After deploying, check that a response's
  `x-vercel-id` header reads `bom1::bom1::…` instead of `bom1::iad1::…`. If the Vercel project
  has a region set in its settings, `vercel.json` takes precedence.
- **Rate-limit keys.** The AI and chat limiters now keep separate counters (`ai:<user>` and
  `chat:<user>`). Old rows keyed by the bare user id stop being read and expire on their own.
- **Admins.** An admin account has every Premium feature without a pass, with a ceiling of 1,000
  uses a month per AI feature. Nothing is stored for this; it follows `users.is_admin`.
- **Joint safety.** Which joints an exercise loads heavily is worked out in code
  (`src/lib/exercise-joints.ts`) from movement patterns, primary muscles and names; rows in
  `joint_involvement` with level `high` are added on top. Swap options with no hand-picked
  alternatives are worked out from the same movement pattern and primary muscles.

## AI providers: OpenAI and Gemini (no migration)

Every model call goes through `src/lib/ai-provider.ts`. Gemini is reached through its
OpenAI-compatible endpoint, so no second SDK is needed. Set in Vercel (server only):

| Variable | Meaning |
| --- | --- |
| `GEMINI_API_KEY` | Google AI Studio key. Optional if `OPENAI_API_KEY` is set. |
| `GEMINI_MODEL` | Default `gemini-3.5-flash` (gemini-2.5-flash no longer answers). Check what the key can use with the script below. |
| `GEMINI_REASONING_EFFORT` | `low` by default (`none`, `low`, `medium`, `high`, `default`). |
| `AI_PROVIDER` | `openai` or `gemini`: asked first. Default: OpenAI when its key is set. |
| `AI_FALLBACK` | `off` stops the other provider answering when the first fails. |

At least one of `OPENAI_API_KEY` and `GEMINI_API_KEY` is required in production. With both, a failed
call (error or timeout) is tried once on the other; a stream falls back only if it never started.
Usage logs record the model asked first. Check keys without printing them:

    node --env-file=.env scripts/check-ai-providers.mjs

## Account deletion

Deleting an account (by the person on the website or phone, or by an admin) removes workouts, plans, pain, soreness, measurements, medical history, chat, AI usage, favourites, achievements, wearable data, videos, push tokens and sessions, and anonymises the user row. These are kept:

- `payments`, `payment_orders` and `subscription_history`: financial records. After a permanent delete by an admin, payments and payment orders stay with no user attached.
- `admin_activity_logs`: the record of staff actions.

Uploaded video **files** stay in S3. The deletion is logged with a count (`storedVideoFiles`). Remove the files from the bucket by hand until storage deletion is built. Video upload is switched off, so new files are not being added.

## Secrets

CI runs `npm run check:secrets` on every tracked file. An earlier version of `drizzle.config.ts` contained a database password; it is gone from the code but remains in git history. If that password is used anywhere, change it.

## Framework upgrade (branch `stage-2-next-upgrade`)

This branch moves the app from Next.js 14 to 16 and React 19. Before deploying it:

1. Set the Vercel project's Node.js version to 22 (Project Settings → General). Next 16 needs Node 20.9 or newer; CI uses 22.
2. Deploy it to a preview first and sign in, open a plan, start a checkout and log a set there.
3. Keep the current production deployment ready to promote again. No database migration belongs to this upgrade, so rolling back is only a redeploy.

The request filter is now `src/proxy.ts` (it was `src/middleware.ts`). It runs on Node rather than the edge runtime.

## Later deployments

The server applies pending migrations when it starts, so **back up before deploying any version that adds a migration**:

```bash
npm run db:backup            # uses DATABASE_URL; writes ~/GuideMeCoach-backups/<time>/
DATABASE_URL="<production>" npm run db:migrate
```

## Backups

`npm run db:backup [folder]` saves the app's schemas (`public`, `drizzle`) from one consistent read-only snapshot. It writes the structure (`schema.sql`, `schema-after-data.sql`), every table's rows as CSV, and `manifest.json` with row counts and checksums. It changes nothing in the database and works with any server version, so it does not need a `pg_dump` that matches Supabase's Postgres 17. Supabase's own schemas (`auth`, `storage`, …) are not included; the app does not use them. The files hold personal data: the script refuses folders inside the repository and makes them readable only by you. Keep them off shared drives and delete old ones you no longer need.

To restore, create an **empty** database and run:

```bash
node scripts/restore-database.mjs ~/GuideMeCoach-backups/<time> "<empty database URL>"
```

It checks every file against the manifest first and every table's row count afterwards. It never reads `.env` and refuses a database that already has tables, so it cannot overwrite live data. To recover production, restore into a new database, check it, then point `DATABASE_URL` at it.

The first verified backup of production was taken on 25 December 2026. Restored locally, it matched production's structure and every row; the only difference was the request counters, which had moved on since the snapshot.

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
