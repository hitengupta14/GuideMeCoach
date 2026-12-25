# Implementation plan

Nine stages. Each ends with a working app and a review. Work starts only after approval.

## Working rules

- One concern per pull request, with no redesign mixed into fixes.
- Write a failing test first for every reproduced defect.
- Keep existing API responses compatible. Add new fields or versions, then retire old ones after mobile clients update.
- Database changes add first and remove much later.
- Put risky changes behind a flag that can be turned off.
- Update these documents when behaviour changes.

## Definition of done

Types, lint, build and tests pass. Success, failure, empty and permission cases are covered. Screens pass keyboard, contrast and phone checks in both themes. Errors are reported. Rollback is written down.

## Stage 1: Stabilization

**Goal:** stop losing payments, workouts and trust.

| ID | Issue | Severity | Size |
|---|---|---|---|
| QA-01 | There are no automated tests | P1 | L |
| QA-02 | Error monitoring never starts | P1 | S |
| QA-03 | Eight routes wrap the request in a way that can crash | P1 | S |
| PAY-01 | A failed activation is acknowledged as success | P0 | M |
| PAY-02 | Upgrading mid-month can leave AI locked | P0 | S |
| PAY-03 | Amount, plan and capture state are not checked | P0 | M |
| PAY-04 | Checkout promises a 7-day free trial that does not exist | P0 | S |
| PAY-05 | Activation depends on order notes reaching the payment event | P0 | S |
| UX-01 | Web notifications never appear | P0 | S |
| UX-02 | Landing claims do not match the product | P1 | S |
| DB-01 | The database cannot be rebuilt from migrations | P1 | M |
| WRK-01 | Sets with decimal weights or RPE cannot be saved | P0 | M |
| AI-01 | The "medical-safe" filter removes nothing | P0 | L |
| AI-02 | Condition names do not match between the form and the safety rules | P0 | M |
| AI-04 | Joint and pain data do not protect the AI plan | P1 | M |
| AI-08 | Video form analysis is fake | P1 | S |
| SEC-08 | Two expensive endpoints are open to anyone | P1 | S |

Order:

1. Turn on error monitoring and create a test setup with a disposable database.
2. Correct false claims and the trial; mount the toast region. No migration needed.
3. Restrict generated plans for users with declared conditions until reviewed safety data exists.
4. Fix quota calculation.
5. Back up production, then settle the migration baseline.
6. Store decimal weights and effort.
7. Add payment orders, webhook retries and reconciliation.
8. Load and review exercise safety data, then lift the restriction.

**Exit:** payment failure, replay, wrong amount and missing-note tests pass; 22.5 kg saves on web and mobile; no exercise ruled out for a declared condition appears in a plan.

**Rollback:** each item ships separately. The plan restriction is a flag. New payment tables can be ignored without affecting old records.

### Stage 1 status (21 December 2026)

Code is complete on the branch `stage-1-stabilization`. It is not deployed. Follow [DEPLOYMENT.md](../DEPLOYMENT.md): the database migration must run before the new code goes live.

| Status | Issues |
|---|---|
| Fixed in code | QA-01, QA-02, QA-03, PAY-01, PAY-02, PAY-03, PAY-04, PAY-05, UX-01, UX-02, DB-01, WRK-01, AI-02, SEC-08 |
| Made safe, not finished | AI-01 and AI-04: generated plans are paused for anyone who reports a condition, injury or pain. Lifting the pause needs exercise safety data reviewed by a qualified professional. |
| Made honest, not built | AI-08: video form analysis now says it is not available. |

Exit criteria:

- Payment failure, replay, wrong amount and missing-note tests pass.
- 22.5 kg saves through the API used by web and mobile. It has not been tried on a physical phone.
- Users who report a condition get no generated plan, so no ruled-out exercise can appear in one.

Still to check: a Razorpay test-mode purchase, live AI output, real email delivery, and the migration on a copy of production.

Found during Stage 1 and fixed afterwards:

- Body weight and measurements now keep decimals (migration `0002_decimal_body_weight`).
- Alternatives link only to exercises that exist and are approved. Only 11 of 536 exercises have any alternatives.
- The AI planner form is readable in dark mode.
- "Cancel subscription" and "Resume" are no longer offered to customers, because nothing renews. The routes remain for older app versions.

Still true: only 4 of 536 seeded exercises have a demo video.

## Stage 2: Security and architecture

**Goal:** close account and privacy gaps, and create safe places for business rules.

| ID | Issue | Severity | Size |
|---|---|---|---|
| SEC-01 | Support admins receive password hashes | P1 | S |
| SEC-02 | Account pre-hijacking through Google sign-in | P1 | S |
| SEC-03 | Changing a password does not end other sessions | P1 | S |
| SEC-04 | Refresh rotation breaks with two tabs and is not single-use | P1 | M |
| SEC-05 | Refresh tokens are stored in plaintext and sent to browser JavaScript | P1 | M |
| SEC-06 | Deleting an account leaves health data behind | P1 | M |
| SEC-07 | A support admin can block the super admin | P1 | S |
| SEC-09 | Framework is past end of life and has known advisories | P1 | L |
| SEC-10 | Profile update returns token hashes to the account owner | P2 | S |
| SEC-11 | Profile and medical inputs lack schema validation | P2 | M |
| SEC-12 | Account enumeration and weak hashing cost | P2 | M |
| SEC-13 | CSP is loose for scripts and blocks exercise videos | P2 | M |
| SEC-14 | Health details reach logs and caches | P2 | S |
| SEC-15 | A database connection string with a password is committed | P2 | S |
| DB-02 | Missing uniqueness rules | P1 | M |
| DB-03 | Hard delete fails for anyone who has paid | P1 | M |
| DB-04 | Health and billing facts are stored in more than one place | P2 | L |
| DB-05 | Timestamps have no timezone and some types are wrong | P2 | M |
| QA-04 | Dead and duplicated code hides real behaviour | P2 | M |
| PAY-09 | Signature comparison is not constant-time | P2 | S |

Move rules out of routes in this order: payments, workouts, planning, AI. Each moves only when a test covers it. Upgrade Next.js on its own branch, following the official steps one major version at a time.

**Exit:** old sessions end after a password change; two tabs stay signed in; deletion leaves no health data; the app runs on a supported framework version.

**Rollback:** accept old and new refresh tokens during the change. Keep the previous deployment ready during the framework upgrade.

### Stage 2 status (21 December 2026)

On the branch `stage-2-security`. Not deployed; see [DEPLOYMENT.md](../DEPLOYMENT.md) for the migration order and the timezone check.

| Status | Issues |
|---|---|
| Fixed in code, with tests | SEC-01, SEC-02, SEC-03, SEC-04, SEC-05, SEC-06, SEC-07, SEC-10, SEC-11, SEC-12, SEC-14, SEC-15, DB-02, DB-03, DB-05, PAY-09 (Stage 1) |
| Partly fixed | SEC-13: services are listed, video embeds work, and the payment permission allows Razorpay. Inline scripts are still allowed, because a per-request nonce would stop every page from being cached. QA-04: eight unused modules removed. The parallel `user/` and `v1/` APIs remain until a v1 contract is published. |
| Fixed on its own branch | SEC-09: Next.js 14 → 15.5 → 16.5 and React 19, on `stage-2-next-upgrade` (two commits, one per major version). See below. |
| Not started | DB-04 (one source of truth for health and billing facts). It needs the Stage 4 screens to move first. |

Known gap: uploaded video files are not removed from S3 when an account is deleted (the database rows are). Video upload is switched off.

#### Framework upgrade (SEC-09)

Next.js 14 stopped receiving security fixes in October 2025, and 15 is supported only until about 31 January 2027, so the branch moves to 16, the current supported line. It follows the official guides and codemods, one major version per commit:

- **Next 15 and React 19:** `params` and `searchParams` are awaited everywhere. `request.ip` is gone, so one `clientIpAddress` helper reads the proxy header. Server render errors now reach Sentry (`onRequestError`), and a plain root `global-error` page reports a crash of the root layout.
- **Next 16:**
  - `middleware.ts` is now `proxy.ts`. It is the same code and runs on Node.
  - Builds use Turbopack. The custom webpack hook only hid a warning, so it is gone.
  - `next lint` is replaced by the ESLint 9 CLI with a flat config.
  - Node 20.9 or newer is required; CI uses Node 22.
  - Sentry is updated within version 10.
- **New lint rules (React hooks v7):** these found real defects, now fixed:
  - The workout timer only updated when something else re-rendered.
  - Alternative-exercise sections were remounted on every render.
  - Six effects called functions declared after them.
  - The admin metrics page built its JSX inside a try/catch.
  
  One rule, `set-state-in-effect`, is a warning for now: about 37 places load data with `setState` inside a mount effect. Stages 3 and 4 move those pages to React Query, and then it goes back to an error.

Checked on the branch: type-check (web and mobile), lint with no errors, 45 of 45 tests, a production build, and a live browser run. The live run covered:
- the checkout failure message
- the AI safety pause for knee pain
- the video embed
- browser and webhook error reports, with personal data hidden
- the cron secret
- sign-in redirect, security headers and the CSRF check in the proxy
- no content-policy violations

Not checked: a deployment on Vercel, and real devices.

Watch in later stages: the shared JavaScript for every page grew from 87.6 kB to 103 kB with React 19 (measured on Next 15). Stage 8 should measure it again under Turbopack.

## Stage 3: Design system

**Goal:** shared tokens and components, used first on simple pages.

| ID | Issue | Severity | Size |
|---|---|---|---|
| UX-04 | Forms are unusable with a screen reader | P1 | M |
| UX-09 | Interaction patterns are inconsistent | P2 | L |
| UX-10 | Some text is too faint | P2 | S |

Build tokens, buttons, fields, dialogs, toasts, panels and states. Prove them on Settings and Pricing.

**Exit:** both themes and all states reviewed on real pages; no critical accessibility findings there.

### Stage 3 status (21 December 2026)

On the branch `stage-3-design-system`, built on `stage-2-next-upgrade`. Not deployed.

| Status | Issues |
|---|---|
| Fixed on Settings and Pricing | UX-04, UX-09, UX-10 |
| Started for the whole app | UX-03: the theme is set before the first paint; pages move to the semantic colours in Stage 4 |

What exists now:

- **Tokens.** [src/design/tokens.ts](../../src/design/tokens.ts) is the one source for colour. Tailwind turns it into CSS variables for both themes (`bg-surface`, `text-muted`, `bg-action-fill` and so on). A test checks every text and control pair in both themes, and the mobile text colours.
- **Fonts.** Archivo for headings and numbers, Hind for body text, both served from our own domain by `next/font`.
- **Components** in `src/components/ui`:
  - `Button` and `ButtonLink`
  - `Field` with `TextInput`, `Select`, `Textarea` and `Switch`
  - `Dialog` and `useConfirm`
  - `PageHeader` and `Panel`
  - `Notice`, `StatusPill`, `Skeleton`, `EmptyState`, `ErrorState` and `LockedState`
  - one themed toast region
- **App-wide.** A "Skip to content" link, one `main` landmark per page (inner ones removed), reduced-motion support, and a lint rule against browser `alert`/`confirm`. It is an error on migrated pages and a warning elsewhere, where 45 remain.
- **Settings.**
  - The theme choice now applies straight away. "Match my device" was added.
  - Profile visibility, Email updates and Clear cache were removed, because nothing read them or did anything.
  - Password changes check the server's rule first, and focus moves to the first error.
  - Account deletion asks once, in a dialog.
- **Pricing.** Features are taken from the limits the server enforces. "Ad-free", "Priority support", "Early access" and "Most popular" were removed, because nothing in the product backs them. The yearly saving is calculated per region.

Checked: axe found no critical or serious issues on either page, in both themes, at 390 and 1366 pixels. A browser run confirmed the theme change, error focus, linked error text, Escape closing the dialog, and focus returning. The run also covered 48 of 48 tests, the type-check and the build.

Not checked: VoiceOver or TalkBack by a person.

For Stage 7 (PAY-08): the 7-day refund promise is policy text, and refunds are not yet recorded (PAY-06).

## Stage 4: Core redesign

**Goal:** Today, Plan, Train, Progress and Coach.

| ID | Issue | Severity | Size |
|---|---|---|---|
| UX-03 | Dark mode is broken on core screens | P1 | L |
| UX-05 | No clear next step for returning users | P1 | L |
| UX-07 | One failed request blanks the Progress page | P1 | S |
| UX-08 | Exercise picker renders all 536 exercises | P2 | M |
| WRK-02 | Opening a workout counts as completing it | P1 | M |
| WRK-03 | Offline sync can duplicate workouts | P1 | M |

Release in this order: Train, Today, Plan, Progress, Coach, then landing and onboarding. The logger comes first because it is used most.

**Exit:** a new user can sign up, get a plan, log a workout and see the result on a phone without help. Old addresses redirect.

**Rollback:** each destination has its own flag and the old page stays until it is stable.

### Stage 4 status (21 December 2026, done)

All six Stage 4 issues are fixed.

- **WRK-02.** A workout opens as `in_progress` and counts only when finished; discarding marks it `abandoned`. Migration 0007, with a backfill for opened-and-never-used sessions. Every workout count filters on finished sessions.
- **UX-05 navigation.** Five destinations: Today, Plan, Train, Progress and Coach. Older pages sit inside them as section tabs. Desktop puts the destinations in the header rather than a side rail (reason in DESIGN_SYSTEM_SPECIFICATION.md). Phones get a labelled bottom bar. The account menu holds Profile, Premium, Nutrition, Export and tools, Settings, Admin and Log out. The logger hides navigation while a workout is open (`useNavFocus`).
- `/dashboard` redirects to `/today`. Its two unique panels moved to Coach → Insights; Nutrition and the profile summary already had their own pages. `/ai-features` redirects to `/pricing`.
- **Coach → Insights** loads each panel on its own, with retry, and in both themes. Three honesty fixes on the way:
  - Workout adjustments need 3 finished workouts in 30 days. Intensity advice needs logged effort (RPE); before, missing RPE was read as "easy" and produced "push closer to failure".
  - When the AI is unavailable, weekly insights say so. They used to show six stock lines as if they were analysis. With no workouts there is no AI call at all.
  - Exercise suggestions never worked from the dashboard, because it always sent an empty exercise list. The API now uses the person's own recent exercises when none are sent.
- **UX-05 Today.** Shows the next planned workout first, with one Start button. A workout left open in the last 7 days is shown at the top, with "Count it as done" (timed to the last logged set) or "Discard it".
- **UX-08 Train.** The exercise picker loads 24 at a time from the server, with search and filters, instead of rendering all 536. The logger uses labelled fields, a confirm dialog for discarding and a sticky finish bar. A selection bug (the toggle compared the wrong id) is fixed.
- **UX-07 Progress.** One query per panel. A failing endpoint shows "did not load" with Try again in its own panel; the rest of the page still loads. Charts use theme colours and describe their data for screen readers. Measurements save without a page reload.
- **WRK-03 phone offline queue.** A queued workout's id is now a UUID and becomes the server session id, so a retried upload reuses the same session; the server already updates (rather than adds) logs and sets it has seen. Workouts queued by older app versions get a UUID before their first upload. Only one upload runs at a time, and a workout saved during an upload is kept.
- **UX-03 dark mode.** The remaining 52 screens use the theme tokens, so dark mode works everywhere outside Admin. Browser `alert` and `confirm` are replaced by toasts and the confirm dialog on Plan and Coach screens.
- **Landing and sign-up.** The landing page shows the library's real counts (from the database, refreshed hourly; hidden if it cannot be read) instead of fixed numbers, says what is free and what Premium adds in the pricing page's terms, and carries the medical disclaimer. "Authoritative source" and "0 Guesswork" were removed. Sign-up and log-in errors are announced to screen readers, and the logo is readable in dark mode.
- Removed: three components nothing imported (`MyPlans`, `PlanDisplay`, `QuestionnaireForm`).

Checked:

- Every page (25 signed-in, 9 signed-out, plus Exercises and Pricing signed out) in both themes at 390 and 1366 pixels: 144 axe runs. Findings on 9 pages (missing headings, unlabelled fields, one contrast failure in dark mode) were fixed and re-checked clean.
- Progress with the volume endpoint blocked: only that panel shows the error, with Try again.
- Browser runs of the Train logger, discard, and Today's "Count it as done".
- 56 of 56 tests (new: repeated phone upload makes one workout, one log and one set), web and mobile type checks, lint (0 errors), build, and the live check.

Not checked: the phone app on a device (only its type check), VoiceOver or TalkBack by a person, production data.

Differs from the plan: the rollback is per commit, not per-destination flags. Each destination shipped as its own commit, and the old pages it replaced are redirects that can be reverted.

Known gaps carried forward: 45 lint warnings (mostly `set-state-in-effect`, and `alert` in Admin); Admin still uses the old palette; Achievements cannot be earned yet (WRK-04, Stage 6).

## Stage 5: AI

**Goal:** useful, safe and explainable coaching.

| ID | Issue | Severity | Size |
|---|---|---|---|
| AI-03 | The advertised 12-week generator produces empty plans and is unreachable | P1 | L |
| AI-05 | When AI fails, a user can receive another user's plan | P1 | S |
| AI-06 | AI outages are recorded as successes and charged to the user | P1 | S |
| AI-07 | Adaptive advice is wrong for common users | P1 | M |
| AI-10 | AI plans hold one week and use little of the profile | P2 | L |
| AI-11 | The coach does not know the user | P2 | L |
| AI-12 | Model output and quota writes are loosely handled | P2 | M |

Build one gateway for context, limits, validation, cost and failure. Create the test cases before changing prompts.

**Exit:** no safety violations in the test set; failures never cost a credit; every proposal gives its reason.

### Stage 5 status (25 December 2026, done; committed locally, not deployed)

Done:

- **AI-05, AI-06, AI-12 failures.** A credit is taken atomically before each AI call and refunded if the call fails, times out, returns nothing, or returns output that fails its schema. Failures are logged as failures. Chat questions are saved only together with a real answer. A streamed answer that breaks part-way sends the screen an error event and costs nothing. Canned and stock answers ("Barbell Squat", fallback chat text) are gone. No path returns a plan cached for another person.
- **AI-03 standard plan.** The rule-based generator now builds usable plans from the real library. It takes muscle regions in turn, allows at most 2 compound lifts and 3–6 exercises a day, caps sets by level, uses mobility drills only for posture, rehab and flexibility goals, and caps beginners at 4 days. It computes 12 weeks of progression with a deload at the end. `/api/planner/generate` uses it, and so does the AI planner when every AI attempt fails: the person gets their own clearly named standard plan at no cost.
- **AI-07 check-in advice.** Adherence is measured against the active plan's own days a week, and only over time the plan has existed. Effort and energy count only where they were logged. Fewer than 2 finished workouts gives "not enough data". Pain always comes first: an easier week, plus when to see a doctor or physiotherapist, with no diagnosis. Each check-in stores a proposal with its reason and the exact set changes. The person applies it to their next week of workouts (once, row-locked) or keeps their plan. Adaptive recommendations now tell the model the plan's real training days.
- **AI-11 coach.**
  - A red-flag check runs before any model call in chat, streamed chat and form coaching:
    - Emergency signs (chest pain, trouble breathing, fainting, stroke signs, loss of bladder control) point to 112 or an emergency department.
    - Thoughts of self-harm point to Tele-MANAS (14416) and 112.
    - Urgent signs (numbness, swelling, a pop, severe pain, dark urine, palpitations, head knocks) mean stop and see a doctor or physiotherapist.

    These replies are fixed text, free, available without a subscription, and saved in the conversation.
  - The coach receives a short record of the person: goal, setup, reported conditions and exclusions, pain areas and recent pain, active plan and next workout, recent workouts, and the latest check-in. The record holds only the first name, no contact details, and user text is flattened to one line per fact.
  - There is now one versioned prompt (`COACH_PROMPT_VERSION`, in `src/lib/coach/prompt.ts`) with the safety rules. Chat, form coaching and exercise suggestions all use it.
- **AI-10 AI plans.** The exercises offered to the AI are ranked by fit, with every movement pattern represented, instead of the first 90 names alphabetically. Saved AI plans hold 4–12 weeks: the AI picks the week, and code computes the progression. The output budget grows with the number of training days.

Checked:

- 132 of 132 tests. New:
  - AI failure and quota races.
  - The level × days × goal plan matrix on the real seed library.
  - Check-in histories: zero, low, perfect and overreaching.
  - Apply, dismiss and ownership of check-in suggestions.
  - The coach evaluation set: 27 warning-sign messages, 20 ordinary questions including negations, prompt rules, record injection, and end-to-end routes with a stand-in model.
  - Shortlist coverage and multi-week AI plans.
- Web type check, lint on changed files, and production build.
- Browser runs against a scratch database:
  - Check-in suggestion, reload, apply, then Today shows the reduced sets.
  - A warning-sign message in the coach chat with no AI key set up.

Not checked:

- Wording of live model answers. The evaluation set checks everything the app controls; a run against the real model needs the owner's approval and key.
- The phone app on a device.

Known gaps carried forward:

- The recovery score still says "Excellent" right after pain is reported (AI-09, Stage 6; fixed in Stage 6).
- The phone app has no weekly check-in yet; it is on the web Recovery page only.
- The red-flag check is word-based. It errs towards caution, so a message that only mentions swelling, for example, gets the care reply.

## Stage 6: Analytics and engagement

**Goal:** trustworthy progress and healthy motivation.

| ID | Issue | Severity | Size |
|---|---|---|---|
| AI-09 | Recovery score ignores pain | P1 | M |
| WRK-04 | Achievements can never be earned | P1 | M |
| WRK-05 | Days and weeks are calculated in server time | P2 | M |
| WRK-06 | Some calculations are wrong | P2 | M |

**Exit:** streaks and achievements come only from completed work, and match hand-checked examples.

### Stage 6 status (25 December 2026, done; committed locally, not deployed)

Done:

- **AI-09 recovery.** The recovery status now puts pain and warning signs first:
  - Warning signs in the last 7 days show no score, only advice to see a professional. Chest pain or dizziness points to 112.
  - Recent pain of 7 or more caps the score at 30; pain of 4–6 caps it at 59.
  - With no data, no score is shown.
  - Only finished workouts count.
  - Logging pain returns the care advice right away, on the web and in the phone app.
- **WRK-05 time zones.**
  - Each person has a time zone (default Asia/Kolkata). The web and phone apps send the device's zone.
  - Days, weeks (starting Monday), streaks, the calendar, monthly windows and check-in weeks are all counted in that zone.
  - Reminders go out at the person's chosen hour (Settings → Reminder time), at most once a day.
- **WRK-06 one metrics module.** `src/lib/metrics/training.ts` holds the one definition of a training day, streaks (a streak survives until the end of the day after the last workout), weekly counts, volume and zone maths. Every analytics route uses it. Fixed along the way:
  - The calendar dropped the last day of each month.
  - Volume charts left out the current week.
  - Progressive overload counted rep entries instead of reps.
  - Two routes disagreed on what a streak is.
- **WRK-04 achievements.**
  - One rule set (`src/lib/achievements/rules.ts`) is shared by both routes and the page.
  - Badges are awarded when a workout is finished or a check-in saved, once only. People with a history get theirs the next time they open the list.
  - Badges that rewarded training through pain, or things the app never measured, were dropped, with the reasons in the file.

Checked:

- 157 of 157 tests, including hand-worked fixtures:
  - India just after midnight, and New York across daylight saving.
  - Streaks, week streaks, windows and volume.
  - Each badge at, below and above its threshold.
  - A first workout awarding one badge once, and backfill for a long-time user.
  - Reminders sent once a day after the person's hour.
  - The time zone route, and the calendar's last day of the month.
- Web and phone type checks, lint (no errors) and a production build.
- Browser runs against a scratch database of the Achievements, Settings and Recovery pages, light and dark, desktop and phone, with no accessibility findings.

Not checked:

- Push notifications reaching a real phone.
- The phone app on a device.

Known gaps:

- The reminder job runs once a day, because Vercel Hobby allows only daily cron jobs. It runs at 12:30 UTC (18:00 in India), so a reminder arrives at the first run on or after the person's chosen hour. Exact hours need an hourly schedule (`30 * * * *`) on a paid plan; the code already supports it.
- In the first week after deployment, a check-in week that used to start at UTC Monday now starts at local Monday. That week may get a second check-in row.
- The phone app still has no weekly check-in.

## Stage 7: Admin and business

**Goal:** run the business without database access.

| ID | Issue | Severity | Size |
|---|---|---|---|
| PAY-06 | Refunds, disputes and failed payments are not recorded | P1 | M |
| PAY-07 | There is no renewal, yet the UI behaves as if there is | P1 | L |
| PAY-08 | Pricing presentation is inconsistent | P2 | M |
| PAY-10 | Invoices are not reliable financial documents | P2 | M |
| UX-06 | Admin is unusable on phones | P1 | M |
| ADM-01 | Email campaigns are unsafe at scale | P1 | L |
| ADM-02 | Two settings do nothing | P2 | S |
| ADM-03 | No revenue view and unreliable totals | P2 | M |

**Exit:** admin revenue matches Razorpay for a chosen period; campaigns can pause, resume and respect unsubscribes.

### Stage 7 status (25 December 2026, done; committed locally, not deployed)

Decisions from the product owner:
- Premium is a prepaid pass. It does not renew.
- Customers outside India pay in US dollars.
- The business is not registered for GST, so documents are payment receipts with no tax lines.

Done:

- **PAY-08 one price list.** `src/lib/plans.ts` holds every price.
  - ₹299 a month and ₹2,499 a year in India; $5 and $49 elsewhere.
  - The server picks the currency from the request's country, or from the tier a person first paid in, and the pages show that price.
  - The pay button says the exact amount. If Razorpay refuses dollars, checkout fails with a clear message. It never charges rupees instead.
- **PAY-07 honest passes.**
  - "Premium until <date>. It does not renew." Cancel and resume no longer pretend to do anything.
  - Reminder emails go out 7 days and 1 day before a pass ends, once each (`billing_reminders`). Free grants get none.
- **PAY-06 refunds, disputes, failed payments.**
  - Razorpay refund, dispute and failed-payment events are recorded (`payment_adjustments`). Amounts are kept in minor units (`payments.amount_minor`, `refunded_minor`).
  - A full refund or a lost dispute removes the access that payment gave, once.
  - Admins can refund from Billing; the refund goes through Razorpay and is logged.
- **PAY-10 receipts.** The PDF is a "Payment receipt": exact amount and currency, any refund, the status, and no tax lines.
- **ADM-03 revenue view.** Admin → Billing shows, for a chosen period in India days:
  - money taken, refunded, lost to disputes, and net, per currency, never mixed;
  - failed payments, first-time buyers, and signups who bought;
  - the period's payments, with a refund action.
  - The dashboard counts paid passes apart from free grants, and only finished workouts.
- **ADM-01 campaigns.**
  - Drafts, a test send to yourself, then a queue (`email_campaign_recipients`). It sends in small batches while the page is open, and a daily job continues anything left.
  - Pause, resume, cancel and retry-failed. Claims use SKIP LOCKED and each send has an idempotency key, so nobody gets an email twice.
  - Every email has a signed unsubscribe link and one-click List-Unsubscribe. There is a News emails switch in Settings, and consent is checked again before each send.
  - "Sent" only when every email was accepted.
- **ADM-02 settings.** Maintenance mode is enforced by the proxy: a maintenance page, and 503 from the API. Admins, sign-in, webhooks, jobs and unsubscribe links keep working. The rate-limit field, which nothing read, is gone.
- **UX-06 admin on phones.** The menu becomes a drawer below the lg breakpoint. Also fixed:
  - the header's Sign out did nothing;
  - Email Campaigns showed to admins who could not open it.

Checked:

- 177 of 177 tests. Among them:
  - Revenue for March 2020 matches hand totals per currency, including a refund of a February payment counted in March, a payment at 23:00 India time on the last day (counted) and one at 00:30 the next day (not counted), and a lost dispute in dollars.
  - Refunds (full and partial), disputes and failed payments, through the webhook.
  - A campaign interrupted mid-batch resumes and emails each person exactly once.
  - Someone who unsubscribes during a campaign is skipped; failures give "Some failed", and retry sends only those.
  - Forged unsubscribe tokens are refused.
  - Maintenance blocks people and the API but not admins, webhooks, jobs or sign-in.
- Web and phone type checks, lint (no errors) and a production build.
- Browser runs against a scratch database:
  - admin dashboard, Billing, Users, Campaigns and Settings on a 390 px phone and on desktop, with no sideways scrolling and no axe findings;
  - the pricing page;
  - unsubscribe with a bad link and with a real one-click request;
  - maintenance on and off on the running server;
  - a campaign started from the page, which, with the network blocked, ended "Failed, 0 sent of 7" with a retry button.

Not checked:

- **Revenue against the real Razorpay dashboard.** Production has no payments yet, so the exit check was done against hand-worked fixtures. Compare one period with Razorpay after the first real payments.
- A real dollar payment. It needs international payments turned on in Razorpay.
- Real refund and dispute webhooks from Razorpay; these were simulated with signed test events.
- Campaign emails through Resend. In tests they went to a stand-in.

Known gaps:

- Campaigns send while the admin page is open. If it is closed, the daily job carries on once a day, because Vercel Hobby only allows daily jobs.
- With maintenance on, pages show the maintenance page with status 200 (a rewrite); the API returns 503.
- Pass reminders depend on the daily job. The "1 day left" email goes out at the first run in the last 24 hours, which can be only a few hours before the end.

## Stage 8: Performance

**Goal:** stay quick with real data.

| ID | Issue | Severity | Size |
|---|---|---|---|
| PERF-01 | Repeated and full-table queries | P2 | S |
| PERF-02 | Lists are not paginated | P2 | M |
| PERF-03 | Data fetching bypasses the cache | P2 | M |
| PERF-04 | Progress carries the heaviest bundle | P3 | S |
| DB-06 | Index script is partly broken and not in the schema | P2 | S |

**Exit:** budgets in [PERFORMANCE_AUDIT.md](PERFORMANCE_AUDIT.md) are met with a large test account.

### Stage 8 status (25 December 2026, done; committed locally, not deployed)

Exit result: five of the six budgets are met with a large account. The first-load JavaScript target of 130 KB is not met. It is not reachable on Next.js 16 with React 19, whose runtime alone is about 120 KB. The budgets it stood for (paint and layout shift on a slow phone) are met. Details are in [PERFORMANCE_AUDIT.md](PERFORMANCE_AUDIT.md#stage-8-results).

Done:

- **DB-06 indexes in the schema.** 28 indexes are declared in `src/db/schema.ts` and `schema-mobile.ts`, and created by migration `0013_stage8_indexes` (create-if-missing only). The old `drizzle/0006` script is marked superseded; production had none of its indexes.
- **PERF-01 queries.**
  - Workout history is one query, including each workout's exercise count.
  - Volume loads muscle links only for the exercises in the person's sets, not the whole catalogue.
- **PERF-02 pages of 50.** `src/lib/pagination.ts` caps lists at 50 and pages by (time, id), so rows sharing a timestamp are never skipped or repeated.
  - Workout sessions and chat messages return the newest 50. With `?paged=1` they return `{ items, hasMore, nextCursor }`; without it, the same array as before.
  - The phone's workout history scrolls in pages; chat on web and phone has "Show earlier messages".
  - Admin → Premium searches and pages on the server (`src/lib/premium-people.ts`).
- **PERF-03 shared cache.** AI allowances use one React Query entry, refreshed after a chat answer, a generated plan or a payment.
- **PERF-04 lighter, ready pages.**
  - Charts, Markdown, the account menu and the dialog library load when needed. First-load JavaScript fell from 224–283 KB to 175–188 KB. `npm run check:bundle` fails if a core page passes 200 KB.
  - The root layout seeds the session and Premium status into the client cache (`src/lib/session-user.ts`), so the header, tabs and Premium gates render with the page.
  - Pricing, Today and Settings arrive with their main data (`src/components/Prefetched.tsx`).
  - The main area is at least one screen tall, so the footer no longer jumps away when a page fills in.

Checked:

- 183 of 183 tests. Among them:
  - 120 sessions paged with shared timestamps;
  - 120 chat messages read back to the start;
  - Premium search and paging;
  - the history count and cap;
  - query plans that use the new indexes.
- Web and phone type checks, lint (no errors) and a production build.
- `npm run check:large-account` on a local copy: 1,000 workouts, 24,000 sets, 2,000 chat messages and 400 weigh-ins. Every main API answered in under 30 ms (median of 15), and every list returned 50 items or fewer.
- In the browser, on a phone profile (4× slower CPU, 150 ms round trip, 1.6 Mbps), with the same large account: the nine core pages were measured signed in, as Premium and signed out.
  - All painted in under 1.2 s, with layout shift 0.000.
  - The slowest real click took 128 ms.
  - There were no axe findings after the fixes.
  - Before the fixes, Workouts and Progress shifted by 0.9, and five pages painted at 3.0–4.5 s.
- Sign-in from a signed-out page lands on Today signed in. Sign-out lands on the home page, signed out.

Not checked:

- Real phones and real networks. The phone profile is an emulation on a laptop.
- Production database latency. Times were measured against a local database; production adds the network to Supabase.
- Real-user Web Vitals. There is no field measurement yet.

Known gaps:

- **First-load JavaScript is 175–188 KB against a 130 KB target.** Getting lower would mean moving core pages from client components to server components, which is a larger change than this stage.
- Pages that read the session are now rendered per request rather than served as static files. The cost is one indexed account lookup and one Premium lookup on each full page load, not on in-app navigation.
- Settings arrives ready only once the person has saved notification choices. Before that, the page fetches them, as before.

## Stage 9: Production readiness

**Goal:** release with confidence.

| ID | Issue | Severity | Size |
|---|---|---|---|
| PAY-11 | Razorpay in the iOS app may be rejected by App Review | P1 | L |
| MOB-01 | Store identity is still a placeholder | P1 | S |
| MOB-02 | Wearable connections are placeholders or built on retiring services | P2 | L |
| MOB-03 | Mobile lint fails on vendored files and admin ships to everyone | P3 | S |

Also required: restore drill, rollback drill, load test, device testing, screen-reader testing, privacy and terms review, store privacy forms, alert owners and a support guide.

**Exit:** the checklist is signed off, with no open P0 and no unaccepted P1.

### Stage 9 status (25 December 2026, done in code; committed locally, not deployed)

Exit result: **not yet signed off.** No P0 is open, and every P1 is fixed in code. Sign-off still needs the owner steps and two open checks (device testing and screen-reader testing) in [RELEASE_CHECKLIST.md](../RELEASE_CHECKLIST.md).

Done:

- **PAY-11 no buying on iPhone.** On iOS the app shows Premium status only: no prices, buy buttons or links to buy. Pricing and Checkout are replaced by a short explanation, even when opened from a link. Android keeps Razorpay. The rule is `CAN_BUY_IN_APP` in `mobile/src/lib/purchase.ts`; the unused `SubscriptionScreen` is removed.
- **MOB-01 store identity.** Name GuideMeCoach; bundle id and package `com.guidemecoach.app`; link scheme `guidemecoach`. Set in `app.json`, the iOS project and Info.plist, and the Android Gradle files and sources. `eas.json` submits Android to the internal track as a draft.
- **MOB-02 wearables hidden.** Off unless `ENABLE_WEARABLES` is exactly `"true"` (`src/lib/wearables.ts`). The connect, connection list, data and sync routes return 404 `WEARABLES_UNAVAILABLE`; the web pages return 404; the phone screen says it is unavailable and the menu item is gone. Disconnect still works, and stored data is kept. Production has no connections or readings.
- **MOB-03 phone lint and admin.** The phone has its own ESLint setup that skips the native folders; lint has 0 errors. Store builds leave the 17 admin screens out (`EXPO_PUBLIC_INCLUDE_ADMIN=0` in the production profile; `mobile/src/navigation/adminScreens.ts`).
- **Account deletion on the phone.** Settings → Delete account, using the same server route as the website (required by Apple 5.1.1(v)).
- **Privacy policy and terms** on web and phone now describe what the app actually collects, the providers it uses (including OpenAI receiving health inputs), deletion, prepaid passes, refunds and the AI's limits. The note that counsel should review them is kept.
- **Drills and load test as scripts:** `npm run drill:restore` (local databases only), `npm run check:load`, `npm run check:large-account`.
- **Release documents:** [RELEASE_CHECKLIST.md](../RELEASE_CHECKLIST.md), [store privacy forms](../release/STORE_PRIVACY_FORMS.md), [alerts and owners](../release/ALERTS.md) and the [support guide](../release/SUPPORT_GUIDE.md).

Checked:

- 196 of 196 tests, including iPhone purchase rules (5), wearables gating (on and off), the release build settings (4) and the phone's Bearer requests passing the CSRF check.
- Web and phone type checks and lint (no errors), and a production build. In that build `/privacy` and `/terms` load and `/wearables/fitbit` and the wearables API return 404.
- Restore drill on the 25 December backup: 45 tables and 2,284 rows in 0.3 s, matching the manifest.
- Rollback drill: migrations 0009–0013 applied and undone; structure and rows matched a fresh restore.
- Load test: 50 signed-in visitors for 60 s on a local production build: 226 requests a second, p95 361 ms, no errors; the exercise search rate limit held.
- An Android export with admin left out: 20 fewer modules, 160 KB smaller, and no admin text in the bundle.
- In the browser after the policy changes: Privacy, Terms and Settings have no axe findings, and the nine core pages still paint in under 0.9 s with layout shift 0.000 on the phone profile.

Not checked:

- Real iPhones and Android phones, and the phone builds on them.
- VoiceOver and TalkBack.
- The policies by a lawyer.
- Load on production. The load test runs only against a local database, so it measures the app, not Supabase or Vercel.

Known gaps:

- The Razorpay SDK is still linked in the iOS build, unused. Removing it needs `pod install` and a build on a Mac.
- Google sign-in and push notifications on the phone need new OAuth clients and `eas credentials` for the new id.
- Alerts: five of the alerts listed in [ALERTS.md](../release/ALERTS.md) are not set up, and no owners are named.

## Tests to build

| Layer | Covers |
|---|---|
| Unit | Pricing, quotas, progression, recovery, dates, safety rules |
| Database | Migrations, constraints, deletion, ownership |
| API | Login, roles, webhooks, workouts, AI failure |
| Browser | Signup, plan, log, upgrade, admin |
| Mobile | Offline sync, session refresh, resume |
| AI cases | Safety, validity, quality, injection |
| Accessibility | Automated on each page, manual per release |

Use the test runner that fits the current setup with the fewest additions, and agree on it at the start of Stage 1.

## Access and help needed

- Razorpay test account and webhook settings
- A staging database and a masked production schema dump
- A limited AI key for testing
- The production Node version
- A qualified reviewer for exercise safety
- Apple and Google developer accounts
