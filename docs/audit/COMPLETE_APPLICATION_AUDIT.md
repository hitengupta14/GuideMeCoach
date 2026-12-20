# Complete application audit

> This describes the app before Stage 1. For what has been fixed since, see [Stage 1 status](IMPLEMENTATION_PLAN.md#stage-1-status-21-december-2026).

Commit `32d9602`. Reviewed 20–21 December 2026.

## Overall health

GuideMeCoach has broad features, a solid exercise catalog and several good foundations. It should not take new paying customers yet. Payment activation can fail silently, upgrades can leave the paid features locked, and the injury filter that the product advertises does nothing.

These faults can be fixed without a rewrite. Most trace back to four causes:

1. **Claims ahead of code.** Trial, video demos, medical safety and 12-week plans are advertised but absent.
2. **Failures reported as success.** Webhooks, AI outages and empty plans all return success.
3. **The same fact stored twice.** Plan status and quota, injury lists, and schema and migrations have drifted apart.
4. **No safety net.** There are no tests and no working error monitoring.

## Scores

| Area | Score | Reason |
|---|---|---|
| Architecture | 5/10 | Sensible single app with shared API; logic sits in routes and APIs are duplicated |
| Code quality | 5/10 | Strict types pass and naming is clear; large components and dead modules |
| Security | 4/10 | Ownership checks held in every case tested; session, linking and admin gaps remain |
| Performance | 6/10 | Fast locally with modest bundles; unbounded lists and an oversized picker |
| AI implementation | 3/10 | Quotas, caching and schemas exist; safety does not work and one feature is invented |
| Database design | 4/10 | Reasonable model; cannot be rebuilt from migrations, weak constraints |
| UI and UX | 4/10 | Good detail pages; no clear daily path, broken dark mode |
| Accessibility | 3/10 | Login and signup passed automated checks; most other forms did not |
| Testing | 1/10 | No tests; CI does lint, build and smoke checks |
| Product maturity | 4/10 | Wide but shallow; core loops are unreliable |

**Overall: 4 out of 10.** Scores are judgements based on the findings, not measurements.

## What is good and should be kept

- User-scoped routes enforce ownership. All cross-user attempts in testing were refused.
- Every admin route checks a permission, and admin actions are logged.
- Duplicate payment notifications are handled correctly.
- Purchases are not granted from the browser.
- Passwords, verification and reset tokens are hashed, and wearable tokens are encrypted.
- Jobs and JWT setup fail closed when a secret is missing.
- Exercise pages have clear steps, mistakes and alternatives.
- The mobile client refreshes sessions without parallel-request problems.

## How this was checked

| Check | Result |
|---|---|
| Type check, web and mobile | Pass |
| Production build | Pass, with two dependency warnings |
| Mobile lint | Fails on two vendored files only |
| `npm audit` | Web 62, mobile 79 findings |
| Schema push and seed on an empty database | Pass, 536 exercises |
| Replay of SQL migrations | 9 errors, 33 of 42 tables |
| API tests with made-up users | Results cited as "Tested" |
| Pages in headless Chrome with axe | 48 renders across desktop, phone, light and dark |

Runtime tests used a disposable local Postgres 14 database, a production build, dummy keys and no outside network. No project database or `.env` file was used.

**Not tested:** real Razorpay payments, real AI output, email delivery, Google login, push notifications, the mobile app on a device, production data and the production Node version. Local timings do not predict production performance.

## Issue summary

| Severity | Count |
|---|---|
| P0 | 9 |
| P1 | 36 |
| P2 | 27 |
| P3 | 2 |
| **Total** | **74** |

| Evidence | Count |
|---|---|
| Runtime | 32 |
| Code | 40 |
| Hypothesis | 2 |

**Severity:** P0 blocks taking new customers. P1 should be fixed before growth. P2 is planned improvement. P3 is optional.
**Evidence:** *Runtime* was reproduced. *Code* was confirmed by reading. *Hypothesis* still needs a test.
**Size:** S is a focused change, M spans several files or a migration, L is a project.

| ID | Severity | Evidence | Issue | Size |
|---|---|---|---|---|
| PAY-01 | P0 | Runtime | A failed activation is acknowledged as success | M |
| PAY-02 | P0 | Runtime | Upgrading mid-month can leave AI locked | S |
| PAY-03 | P0 | Runtime | Amount, plan and capture state are not checked | M |
| PAY-04 | P0 | Code | Checkout promises a 7-day free trial that does not exist | S |
| PAY-05 | P0 | Hypothesis | Activation depends on order notes reaching the payment event | S |
| AI-01 | P0 | Runtime | The "medical-safe" filter removes nothing | L |
| AI-02 | P0 | Code | Condition names do not match between the form and the safety rules | M |
| WRK-01 | P0 | Runtime | Sets with decimal weights or RPE cannot be saved | M |
| UX-01 | P0 | Code | Web notifications never appear | S |
| PAY-06 | P1 | Code | Refunds, disputes and failed payments are not recorded | M |
| PAY-07 | P1 | Code | There is no renewal, yet the UI behaves as if there is | L |
| PAY-11 | P1 | Hypothesis | Razorpay in the iOS app may be rejected by App Review | L |
| SEC-01 | P1 | Runtime | Support admins receive password hashes | S |
| SEC-02 | P1 | Code | Account pre-hijacking through Google sign-in | S |
| SEC-03 | P1 | Runtime | Changing a password does not end other sessions | S |
| SEC-04 | P1 | Runtime | Refresh rotation breaks with two tabs and is not single-use | M |
| SEC-05 | P1 | Runtime | Refresh tokens are stored in plaintext and sent to browser JavaScript | M |
| SEC-06 | P1 | Runtime | Deleting an account leaves health data behind | M |
| SEC-07 | P1 | Runtime | A support admin can block the super admin | S |
| SEC-08 | P1 | Runtime | Two expensive endpoints are open to anyone | S |
| SEC-09 | P1 | Code | Framework is past end of life and has known advisories | L |
| AI-03 | P1 | Runtime | The advertised 12-week generator produces empty plans and is unreachable | L |
| AI-04 | P1 | Runtime | Joint and pain data do not protect the AI plan | M |
| AI-05 | P1 | Code | When AI fails, a user can receive another user's plan | S |
| AI-06 | P1 | Runtime | AI outages are recorded as successes and charged to the user | S |
| AI-07 | P1 | Runtime | Adaptive advice is wrong for common users | M |
| AI-08 | P1 | Code | Video form analysis is fake | S |
| AI-09 | P1 | Runtime | Recovery score ignores pain | M |
| WRK-02 | P1 | Runtime | Opening a workout counts as completing it | M |
| WRK-03 | P1 | Code | Offline sync can duplicate workouts | M |
| WRK-04 | P1 | Runtime | Achievements can never be earned | M |
| DB-01 | P1 | Runtime | The database cannot be rebuilt from migrations | M |
| DB-02 | P1 | Code | Missing uniqueness rules | M |
| DB-03 | P1 | Runtime | Hard delete fails for anyone who has paid | M |
| UX-02 | P1 | Code | Landing claims do not match the product | S |
| UX-03 | P1 | Runtime | Dark mode is broken on core screens | L |
| UX-04 | P1 | Runtime | Forms are unusable with a screen reader | M |
| UX-05 | P1 | Runtime | No clear next step for returning users | L |
| UX-06 | P1 | Runtime | Admin is unusable on phones | M |
| UX-07 | P1 | Runtime | One failed request blanks the Progress page | S |
| ADM-01 | P1 | Code | Email campaigns are unsafe at scale | L |
| QA-01 | P1 | Code | There are no automated tests | L |
| QA-02 | P1 | Runtime | Error monitoring never starts | S |
| QA-03 | P1 | Runtime | Eight routes wrap the request in a way that can crash | S |
| MOB-01 | P1 | Code | Store identity is still a placeholder | S |
| PAY-08 | P2 | Code | Pricing presentation is inconsistent | M |
| PAY-09 | P2 | Code | Signature comparison is not constant-time | S |
| PAY-10 | P2 | Code | Invoices are not reliable financial documents | M |
| SEC-10 | P2 | Runtime | Profile update returns token hashes to the account owner | S |
| SEC-11 | P2 | Code | Profile and medical inputs lack schema validation | M |
| SEC-12 | P2 | Code | Account enumeration and weak hashing cost | M |
| SEC-13 | P2 | Code | CSP is loose for scripts and blocks exercise videos | M |
| SEC-14 | P2 | Code | Health details reach logs and caches | S |
| SEC-15 | P2 | Code | A database connection string with a password is committed | S |
| AI-10 | P2 | Code | AI plans hold one week and use little of the profile | L |
| AI-11 | P2 | Code | The coach does not know the user | L |
| AI-12 | P2 | Code | Model output and quota writes are loosely handled | M |
| WRK-05 | P2 | Code | Days and weeks are calculated in server time | M |
| WRK-06 | P2 | Code | Some calculations are wrong | M |
| DB-04 | P2 | Code | Health and billing facts are stored in more than one place | L |
| DB-05 | P2 | Code | Timestamps have no timezone and some types are wrong | M |
| DB-06 | P2 | Code | Index script is partly broken and not in the schema | S |
| UX-08 | P2 | Runtime | Exercise picker renders all 536 exercises | M |
| UX-09 | P2 | Code | Interaction patterns are inconsistent | L |
| UX-10 | P2 | Runtime | Some text is too faint | S |
| PERF-01 | P2 | Code | Repeated and full-table queries | S |
| PERF-02 | P2 | Code | Lists are not paginated | M |
| PERF-03 | P2 | Code | Data fetching bypasses the cache | M |
| ADM-02 | P2 | Code | Two settings do nothing | S |
| ADM-03 | P2 | Code | No revenue view and unreliable totals | M |
| QA-04 | P2 | Code | Dead and duplicated code hides real behaviour | M |
| MOB-02 | P2 | Code | Wearable connections are placeholders or built on retiring services | L |
| PERF-04 | P3 | Runtime | Progress carries the heaviest bundle | S |
| MOB-03 | P3 | Code | Mobile lint fails on vendored files and admin ships to everyone | S |

## Where the details are

| Group | Document |
|---|---|
| SEC | [SECURITY_AUDIT.md](SECURITY_AUDIT.md) |
| AI | [AI_SYSTEM_AUDIT.md](AI_SYSTEM_AUDIT.md) |
| DB | [DATABASE_AUDIT.md](DATABASE_AUDIT.md) |
| UX | [UX_UI_AUDIT.md](UX_UI_AUDIT.md) |
| PERF | [PERFORMANCE_AUDIT.md](PERFORMANCE_AUDIT.md) |
| PAY, WRK, ADM, QA, MOB | Below |

## Payments

### PAY-01: A failed activation is acknowledged as success

| | |
|---|---|
| Severity | P0 |
| Evidence | Runtime |
| Category | Payments |
| Size | M |
| Depends on | DB-01, QA-02 |
| Files | src/app/api/webhooks/razorpay/route.ts:95-297 |

- **Current behaviour:** When activation throws, the error is logged and the webhook still returns 200. Tested: a payment that could not be written returned `200 {"success":true}` with no payment row.
- **Expected behaviour:** A processing failure returns 5xx so Razorpay retries, and the event is stored for replay.
- **Root cause:** `handlePaymentSuccess` catches every error and returns normally; missing notes also return early.
- **Business impact:** Customers can pay and get nothing, with no automatic recovery.
- **Technical impact:** No record exists to reconcile from; only a log line.
- **Recommended fix:** Persist each event first (unique event id), process it, rethrow transient failures, add a reconciliation job against Razorpay, and alert on unprocessed events.
- **Tests required:** Force a DB failure and assert 5xx, then replay and assert one entitlement.

### PAY-02: Upgrading mid-month can leave AI locked

| | |
|---|---|
| Severity | P0 |
| Evidence | Runtime |
| Category | Payments / AI quota |
| Size | S |
| Depends on | None |
| Files | src/lib/ai-quota.ts:26,86,108,136,162 |

- **Current behaviour:** A free user who opens any quota-aware screen gets quota rows with limit 0. After paying, the limits stay 0 until the monthly reset. Tested: premium was true, every limit was 0, and chat returned 403 "You've used all 0 AI chat messages".
- **Expected behaviour:** Limits follow the current entitlement immediately.
- **Root cause:** `monthlyLimit` is stored when the row is created and only refreshed at monthly reset.
- **Business impact:** The main paid benefit fails right after purchase, which invites refunds.
- **Technical impact:** Stored data duplicates a value derived from plan status.
- **Recommended fix:** Derive the limit at read time from entitlement and plan; store usage only.
- **Tests required:** Free user opens chat, pays, then immediately sends a message; also test downgrade.

### PAY-03: Amount, plan and capture state are not checked

| | |
|---|---|
| Severity | P0 |
| Evidence | Runtime |
| Category | Payments |
| Size | M |
| Depends on | PAY-01 |
| Files | src/app/api/webhooks/razorpay/route.ts:52-72,95-140 |

- **Current behaviour:** Premium is granted from `payment.notes`. Tested: an authorized-only payment of ₹299 noted as yearly granted 12 months.
- **Expected behaviour:** Grant only for a captured payment whose order, amount, currency, user and plan match a server-side order record.
- **Root cause:** No local order record exists and `payment.authorized` shares the success path.
- **Business impact:** Revenue loss, and access granted for money that may never be captured.
- **Technical impact:** Plan is trusted from event metadata. Whether a customer can alter those notes at checkout needs a Razorpay test-mode check.
- **Recommended fix:** Add a `payment_orders` table at order creation; look up by `order_id`; grant only on `payment.captured` or `order.paid`.
- **Tests required:** Wrong amount, wrong currency, unknown order, authorized-only, duplicate delivery.

### PAY-04: Checkout promises a 7-day free trial that does not exist

| | |
|---|---|
| Severity | P0 |
| Evidence | Code |
| Category | Payments / trust |
| Size | S |
| Depends on | None |
| Files | src/app/subscribe/[plan]/page.tsx:318-345; src/app/pricing/page.tsx:47,64,392; src/components/UpgradeModal.tsx:96; mobile/src/screens/subscription/CheckoutScreen.tsx:519,558; mobile/src/screens/subscription/PricingScreen.tsx:489,536 |

- **Current behaviour:** Web and mobile say "7-day free trial, then billed". Checkout creates a full-price one-time order and no trial logic exists.
- **Expected behaviour:** The offer matches what is charged.
- **Root cause:** Copy written for a subscription product that was never built.
- **Business impact:** Consumer-protection exposure, chargebacks and lost trust.
- **Technical impact:** "Renews in N days" and "Cancel anytime" are also inaccurate, because nothing renews.
- **Recommended fix:** Remove trial and renewal wording now. Build a real trial later if wanted.
- **Tests required:** Copy test that fails if "trial" or "renews" appears while those features are off.

### PAY-05: Activation depends on order notes reaching the payment event

| | |
|---|---|
| Severity | P0 |
| Evidence | Hypothesis |
| Category | Payments |
| Size | S |
| Depends on | Razorpay test account |
| Files | src/app/api/webhooks/razorpay/route.ts:95-117; src/app/api/v1/subscription/create/route.ts |

- **Current behaviour:** The webhook reads `userId` from `payment.notes`. The code sets notes on the order only; no client passes notes at checkout. If they are not copied, every payment is skipped.
- **Expected behaviour:** Activation resolves the user from a stored order id.
- **Root cause:** Undocumented provider behaviour is relied on; the Razorpay pages searched did not confirm it.
- **Business impact:** If notes are not copied, no purchase activates.
- **Technical impact:** Single point of failure on provider metadata.
- **Recommended fix:** Run one Razorpay test-mode payment first, then fix through PAY-03.
- **Tests required:** Test-mode purchase end to end.

### PAY-06: Refunds, disputes and failed payments are not recorded

| | |
|---|---|
| Severity | P1 |
| Evidence | Code |
| Category | Payments |
| Size | M |
| Depends on | PAY-01, PAY-03 |
| Files | src/app/api/webhooks/razorpay/route.ts:45-80 |

- **Current behaviour:** No refund or dispute events are handled; `payment.failed` is only logged. The admin cancel form accepts a `refund` flag that does nothing but enter the log.
- **Expected behaviour:** Refunds and disputes adjust access and are visible to support.
- **Root cause:** Only the success path was designed.
- **Business impact:** Refunded users keep access; support has no history.
- **Technical impact:** Payment state cannot be reconstructed.
- **Recommended fix:** Handle refund and dispute events; record failures; make admin refund real or remove it.
- **Tests required:** Full refund, partial refund, dispute opened and closed.

### PAY-07: There is no renewal, yet the UI behaves as if there is

| | |
|---|---|
| Severity | P1 |
| Evidence | Code |
| Category | Payments / product |
| Size | L |
| Depends on | Product decision |
| Files | src/app/api/user/subscription/*; src/app/api/v1/subscription/*; src/app/pricing/page.tsx |

- **Current behaviour:** Purchases are one-time orders. Cancel and resume only write history rows. Cancel, resume and status exist twice.
- **Expected behaviour:** Either true subscriptions or clearly labelled fixed-term passes.
- **Root cause:** The subscription model was started and not finished.
- **Business impact:** Churn by default at expiry; confusing "cancel" step.
- **Technical impact:** Duplicate endpoints and a dead Stripe-shaped `subscriptions` table.
- **Recommended fix:** Decide: prepaid passes with renewal reminders (fast) or Razorpay Subscriptions with mandates.
- **Tests required:** Expiry, renewal, cancel, resume and grace period.

### PAY-08: Pricing presentation is inconsistent

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Payments |
| Size | M |
| Depends on | PAY-03 |
| Files | src/app/api/v1/subscription/create/route.ts:87; src/lib/pricing.ts; src/app/subscribe/[plan]/page.tsx |

- **Current behaviour:** International shows $5/$49 but charges fixed rupee amounts. The stored pricing tier is ignored (`lockedTier: null`). Yearly savings read 16% on one page and 30% on another; the real figure is about 30%.
- **Expected behaviour:** One price source, one currency shown and charged.
- **Root cause:** Prices are duplicated in pricing, checkout and mobile constants.
- **Business impact:** Confusion at the moment of purchase.
- **Technical impact:** Changes must be made in several files.
- **Recommended fix:** Serve plans from one API; show the exact charge; honour the stored tier.
- **Tests required:** Snapshot of plan API against both clients.

### PAY-09: Signature comparison is not constant-time

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Payments |
| Size | S |
| Depends on | None |
| Files | src/lib/razorpay.ts:161,252 |

- **Current behaviour:** Uses `===`.
- **Expected behaviour:** `crypto.timingSafeEqual` with a length check.
- **Root cause:** Simple string comparison.
- **Business impact:** Low direct risk.
- **Technical impact:** Theoretical timing leak.
- **Recommended fix:** Replace both comparisons.
- **Tests required:** Valid, invalid and wrong-length signatures.

### PAY-10: Invoices are not reliable financial documents

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Payments |
| Size | M |
| Depends on | DB-01 |
| Files | src/app/api/v1/subscription/invoices/[paymentId]/route.ts; src/db/schema-mobile.ts |

- **Current behaviour:** `payments.amount` holds paise while `chargedAmount` holds rupees; the invoice guesses the unit by size. The rupee sign prints as "?", and there are no tax fields.
- **Expected behaviour:** Integer minor units plus currency; correct symbol; tax details if registered.
- **Root cause:** Mixed units in one table.
- **Business impact:** Accounting and compliance problems.
- **Technical impact:** Amounts can be misread by 100x.
- **Recommended fix:** Standardise on minor units with a backfill; fix the font; take tax advice on GST.
- **Tests required:** Invoice for ₹299, ₹2,499 and a foreign payment.

### PAY-11: Razorpay in the iOS app may be rejected by App Review

| | |
|---|---|
| Severity | P1 |
| Evidence | Hypothesis |
| Category | Mobile payments |
| Size | L |
| Depends on | Product decision |
| Files | mobile/src/screens/subscription/CheckoutScreen.tsx |

- **Current behaviour:** The iOS app sells digital access through Razorpay.
- **Expected behaviour:** A purchase route Apple permits in each storefront.
- **Root cause:** One checkout was built for both platforms.
- **Business impact:** Could block the iOS launch.
- **Technical impact:** May need StoreKit and a second entitlement source.
- **Recommended fix:** Confirm against App Review Guideline 3.1.1 for the target storefronts before investing in iOS checkout.
- **Tests required:** StoreKit sandbox, if adopted.

## Workouts and engagement

### WRK-01: Sets with decimal weights or RPE cannot be saved

| | |
|---|---|
| Severity | P0 |
| Evidence | Runtime |
| Category | Workouts |
| Size | M |
| Depends on | DB-01 |
| Files | src/db/schema.ts:457-493; src/app/api/workouts/sets/route.ts; src/components/WorkoutLogger.tsx:408,935 |

- **Current behaviour:** Tested: 22 kg returned 201; 22.5 kg and RPE 7.5 each returned 500. The web form offers 0.5 steps and suggests 2.5 kg jumps.
- **Expected behaviour:** Decimals save exactly.
- **Root cause:** Integer columns.
- **Business impact:** The core action fails at ordinary gym weights.
- **Technical impact:** Offline items with decimals stay queued and fail again on every sync.
- **Recommended fix:** Change weights to `numeric(6,2)` and RPE to `numeric(3,1)` with an additive migration; validate input.
- **Tests required:** 0, 22.5, 102.25, RPE 7.5, offline sync.

### WRK-02: Opening a workout counts as completing it

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Workouts |
| Size | M |
| Depends on | DB-01 |
| Files | src/app/api/workouts/sessions/route.ts; src/app/api/analytics/*; src/app/api/today/route.ts |

- **Current behaviour:** Tested: starting a session with nothing logged produced a 1-day streak.
- **Expected behaviour:** Only finished sessions count.
- **Root cause:** `completedAt` is set at start.
- **Business impact:** Streaks, plan progress and admin numbers are inflated.
- **Technical impact:** Every downstream insight uses bad data.
- **Recommended fix:** Add `startedAt` and `status`; make `completedAt` nullable; mark zero-duration, zero-set sessions as abandoned in a reversible backfill.
- **Tests required:** Start only, finish, resume and offline finish.

### WRK-03: Offline sync can duplicate workouts

| | |
|---|---|
| Severity | P1 |
| Evidence | Code |
| Category | Mobile offline |
| Size | M |
| Depends on | WRK-02 |
| Files | mobile/src/lib/workoutQueue.ts |

- **Current behaviour:** If any call fails midway, the whole workout is replayed with a new session.
- **Expected behaviour:** Replays are idempotent.
- **Root cause:** No client id is sent, though the API accepts one.
- **Business impact:** Duplicate history after poor connectivity.
- **Technical impact:** Concurrent flushes can also overlap.
- **Recommended fix:** Send the queued id as session id; upsert logs and sets; add a flush lock.
- **Tests required:** Fail at each step, then retry.

### WRK-04: Achievements can never be earned

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Engagement |
| Size | M |
| Depends on | WRK-02 |
| Files | src/app/api/badges/check/route.ts; src/app/api/engagement/achievements/route.ts; src/db/seed.ts |

- **Current behaviour:** The badge table is empty after seeding, and the second system compares text ids with UUIDs. Tested: first workout shows 100% progress but not earned.
- **Expected behaviour:** One working system.
- **Root cause:** Two unfinished designs.
- **Business impact:** Motivation feature visibly broken.
- **Technical impact:** Streak badge also allows 2-day gaps.
- **Recommended fix:** Merge into one rule set keyed by stable slugs; seed it; backfill.
- **Tests required:** Each rule at, below and above its threshold.

### WRK-05: Days and weeks are calculated in server time

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Analytics |
| Size | M |
| Depends on | DB-05 |
| Files | src/app/api/analytics/*; src/app/api/cron/daily-reminders/route.ts |

- **Current behaviour:** Streaks and weeks mix local and UTC dates. Reminders run at 18:00 UTC, which is 23:30 in India.
- **Expected behaviour:** User timezone everywhere.
- **Root cause:** No timezone stored.
- **Business impact:** Wrong streaks and late-night notifications.
- **Technical impact:** Mixed date handling.
- **Recommended fix:** Store an IANA timezone; compute by user day; send reminders at the chosen hour.
- **Tests required:** Workouts near midnight IST; daylight-saving zones.

### WRK-06: Some calculations are wrong

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Analytics |
| Size | M |
| Depends on | WRK-02 |
| Files | src/app/api/planner/progressive-overload/route.ts; src/app/api/analytics/progress/route.ts |

- **Current behaviour:** Overload volume multiplies weight by the number of rep entries and sets, not reps. Progress uses the same streak word for a different calculation.
- **Expected behaviour:** One tested metrics module.
- **Root cause:** Logic copied per route.
- **Business impact:** Users see conflicting numbers.
- **Technical impact:** Four streak implementations.
- **Recommended fix:** Create `lib/metrics/training.ts` and use it everywhere.
- **Tests required:** Hand-computed fixtures.

## Admin

### ADM-01: Email campaigns are unsafe at scale

| | |
|---|---|
| Severity | P1 |
| Evidence | Code |
| Category | Admin |
| Size | L |
| Depends on | DB-01 |
| Files | src/app/api/admin/emails/campaigns/route.ts |

- **Current behaviour:** Sends in one request, has no unsubscribe link, no consent check and no resume. Status is "sent" if one email succeeds.
- **Expected behaviour:** Queued, resumable and consent-aware.
- **Root cause:** Simple loop.
- **Business impact:** Spam complaints and partial sends.
- **Technical impact:** Likely to exceed serverless time limits.
- **Recommended fix:** Job table with batches, unsubscribe and test send.
- **Tests required:** Interrupt and resume; unsubscribed user skipped.

### ADM-02: Two settings do nothing

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Admin |
| Size | S |
| Depends on | None |
| Files | src/lib/app-settings.ts; src/app/admin/settings/page.tsx |

- **Current behaviour:** `maintenanceMode` and `apiRateLimit` are saved but never read.
- **Expected behaviour:** Settings work or are removed.
- **Root cause:** UI built first.
- **Business impact:** False confidence during an incident.
- **Technical impact:** Dead configuration.
- **Recommended fix:** Implement maintenance mode; remove the rate-limit field.
- **Tests required:** Toggle and observe behaviour.

### ADM-03: No revenue view and unreliable totals

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Admin |
| Size | M |
| Depends on | PAY-03, WRK-02, DB-04 |
| Files | src/app/api/admin/dashboard/stats/route.ts; src/app/api/admin/subscriptions/route.ts |

- **Current behaviour:** No revenue, refunds, conversion or churn. Premium counts come from the legacy flag and include admin grants.
- **Expected behaviour:** Business figures from payments and entitlements.
- **Root cause:** Counts only.
- **Business impact:** Decisions made without facts.
- **Technical impact:** Opening a workout counts as activity.
- **Recommended fix:** Revenue and funnel view after PAY-03 and WRK-02.
- **Tests required:** Fixture data matches hand totals.

## Testing, monitoring and code health

### QA-01: There are no automated tests

| | |
|---|---|
| Severity | P1 |
| Evidence | Code |
| Category | Testing |
| Size | L |
| Depends on | DB-01 |
| Files | package.json; .github/workflows/ci.yml |

- **Current behaviour:** No test files exist. CI runs lint, build, smoke checks and mobile type checks.
- **Expected behaviour:** Tests on money, safety, auth and logging.
- **Root cause:** Never started.
- **Business impact:** Every release is a gamble.
- **Technical impact:** The defects above passed CI.
- **Recommended fix:** Vitest with a disposable Postgres, then Playwright for five journeys.
- **Tests required:** CI blocks on failure.

### QA-02: Error monitoring never starts

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Monitoring |
| Size | S |
| Depends on | None |
| Files | sentry.client.config.js; sentry.server.config.js; next.config.js |

- **Current behaviour:** No instrumentation file or Sentry wrapper loads the configs. They also use `Sentry.Integrations` and `new Sentry.Replay`, which are undefined in installed version 10.38.
- **Expected behaviour:** Errors and failed payments raise alerts.
- **Root cause:** Config from an older SDK.
- **Business impact:** Outages are found by customers.
- **Technical impact:** `logger` calls to Sentry go nowhere.
- **Recommended fix:** Add `instrumentation.ts` for v10; scrub health data; alert on webhook failures.
- **Tests required:** Trigger a test error in staging.

### QA-03: Eight routes wrap the request in a way that can crash

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Compatibility |
| Size | S |
| Depends on | None |
| Files | src/app/api/analytics/measurements/route.ts; src/app/api/engagement/profile-completion/route.ts; src/app/api/export/workouts/route.ts; src/app/api/recovery/warmup-cooldown/route.ts; src/app/api/planner/{templates,location-switch,progressive-overload,pain-aware-adjustment}/route.ts |

- **Current behaviour:** Tested on Node 26: the first two returned 500. The others share the pattern. The deployed Node version was not tested; CI uses Node 20.
- **Expected behaviour:** Routes use the request they are given.
- **Root cause:** `new NextRequest(req)` on routes without `force-dynamic`.
- **Business impact:** Progress and profile completion may fail after a runtime upgrade.
- **Technical impact:** No Node version is pinned.
- **Recommended fix:** Type the handler as `NextRequest`; remove the wrapper; pin `engines`.
- **Tests required:** Run the routes on the production Node version.

### QA-04: Dead and duplicated code hides real behaviour

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Code health |
| Size | M |
| Depends on | QA-01 |
| Files | src/components/PremiumFeatureGuard.tsx; src/components/ProgressTracker.tsx; src/lib/{exercise-filtering,medical-history,subscription-helpers}.ts; src/lib/planner/{adjust-volume,validation}.ts; src/app/planner/client.tsx |

- **Current behaviour:** Seven unreferenced modules, an unused planner page, several endpoints with no caller, and parallel `user/` and `v1/` APIs.
- **Expected behaviour:** Only live code.
- **Root cause:** Features replaced, not removed.
- **Business impact:** Slower, riskier changes.
- **Technical impact:** Unused safety code gives false comfort.
- **Recommended fix:** Delete after tests exist; publish a v1 contract before merging APIs.
- **Tests required:** Build, type check and mobile contract tests.

## Mobile

### MOB-01: Store identity is still a placeholder

| | |
|---|---|
| Severity | P1 |
| Evidence | Code |
| Category | Mobile release |
| Size | S |
| Depends on | Product decision |
| Files | mobile/app.json; mobile/eas.json |

- **Current behaviour:** Bundle id is `com.anonymous.guidemecoachmobile` and the app name is `guidemecoach-mobile`. EAS submit is empty.
- **Expected behaviour:** Final name and identifiers.
- **Root cause:** Expo defaults.
- **Business impact:** Identifiers cannot change after publishing.
- **Technical impact:** Affects Google login and push setup.
- **Recommended fix:** Choose final ids before any store upload.
- **Tests required:** Release build with login, push and deep links.

### MOB-02: Wearable connections are placeholders or built on retiring services

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Wearables |
| Size | L |
| Depends on | Product decision |
| Files | src/app/api/v1/wearables/{connect,sync}/route.ts; mobile/src/screens/wearables/WearablesScreen.tsx |

- **Current behaviour:** Apple Health "connect" saves a random id and syncs nothing. Google says the Fit APIs, including REST, are deprecated in 2026 and lists 2 November 2026 as the Fitbit Web API shutdown.
- **Expected behaviour:** Real on-device sync or no feature.
- **Root cause:** Server design for on-device platforms.
- **Business impact:** Users connect and see nothing.
- **Technical impact:** The provider code needs replacement.
- **Recommended fix:** Hide the feature; later build HealthKit and Health Connect natively.
- **Tests required:** Real devices with revoked permissions.

### MOB-03: Mobile lint fails on vendored files and admin ships to everyone

| | |
|---|---|
| Severity | P3 |
| Evidence | Code |
| Category | Mobile quality |
| Size | S |
| Depends on | None |
| Files | mobile/package.json (lint script); mobile/src |

- **Current behaviour:** Local lint fails on two Razorpay files under `ios/Pods`. About 17 admin screens are bundled into the consumer app.
- **Expected behaviour:** Clean lint and a lean consumer app.
- **Root cause:** Pods not ignored.
- **Business impact:** Larger app.
- **Technical impact:** Admin surface is visible in the bundle; server checks still apply.
- **Recommended fix:** Ignore Pods; consider web-only admin.
- **Tests required:** Lint passes after pod install.
