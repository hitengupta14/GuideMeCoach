# Product and UX audit

Based on rendered pages at 1366 and 390 pixels, code review and automated accessibility checks. There was no user research or analytics data, so statements about behaviour are expert judgement.

## Conclusion

The app offers many tools but no clear daily path. A person training should open it, see today's session, start, log quickly and see what changed. Today those steps are spread across Dashboard, Today, Planner, Workouts, Progress, Recovery and Insights.

## Six perspectives

| Person | What works | What gets in the way |
|---|---|---|
| First-time visitor | Library is open without an account | Claims are untrue; three equal buttons; nothing shows the product in use |
| New user | Simple signup | A long profile form before any value; injury answers have no effect |
| Free user | Real library, custom planner and logging | No guided plan, although one is promised; decimal weights fail |
| Subscriber | Clear list of limits | May pay and stay locked; limits are tight; coach does not know them |
| Returning user | Today screen is the right idea | It competes with a longer Dashboard; achievements never arrive |
| Admin | Good coverage and audit log | No revenue view; unusable on a phone; health screen misreports |

## Current journey

| Step | Experience now | Risk |
|---|---|---|
| Landing | "100% video demos", "medical-safe" | Trust breaks on the first exercise page |
| Signup | Short form, then email check | Drop-off during verification |
| Onboarding | Full profile required to enter | No visible benefit for effort |
| First plan | AI is locked; custom planner needs expertise | Beginners stall |
| First workout | Good logger, then 22.5 kg fails | Likely abandonment |
| First week | Streak counts opened sessions | Progress means little |
| Upgrade | "Start free trial" charges in full | Refund or dispute |
| Renewal | Access ends | Churn by default |

## Ideal journey

| Step | Target experience |
|---|---|
| Landing | One promise, one action, a real sample session |
| Try | Build a starter session from goal, equipment and days, without an account |
| Signup | Save that plan |
| Onboarding | Ask for details only when they change the plan; ask about injuries with care |
| First workout | Large controls, previous values filled in, works offline |
| After workout | One useful result and the next session date |
| First week | Simple review with one proposed change the user accepts or declines |
| Upgrade | Offered when adaptation becomes valuable, with the exact charge shown |
| Each month | Summary of training and how the plan changed |
| Renewal | Clear date, price and reminder, with easy cancellation |

## Accessibility

Axe reported no WCAG A or AA violations on login, signup, pricing, checkout, Today and exercise detail. Other pages had critical problems:

| Page | Automated findings |
|---|---|
| Profile | 5 unlabelled inputs, 2 unnamed selects |
| Settings | 6 unlabelled inputs, 2 unnamed selects |
| Custom planner | 1 unlabelled input, 3 unnamed selects |
| Workouts | 2 unnamed selects, 2 contrast failures in dark mode |
| Dashboard | 1 unnamed button, 1 unnamed select, 4 contrast failures in dark mode |
| Recovery | 1 unlabelled input, 4 contrast failures |
| Admin users | 1 unnamed select, 15 contrast failures |

Automated tools find only part of the problem. Keyboard and screen-reader testing is still needed.

## Findings

### UX-01: Web notifications never appear

| | |
|---|---|
| Severity | P0 |
| Evidence | Code |
| Category | Feedback |
| Size | S |
| Depends on | None |
| Files | src/hooks/useAPIError.tsx; src/app/providers.tsx |

- **Current behaviour:** Checkout and the planner use toasts, but no `<Toaster />` exists in the app.
- **Expected behaviour:** Messages are visible and announced.
- **Root cause:** The container was never mounted.
- **Business impact:** Payment errors are silent.
- **Technical impact:** All success, loading and error toasts are lost.
- **Recommended fix:** Mount one toaster with screen-reader announcements.
- **Tests required:** Browser test: failed order shows a message.

### UX-02: Landing claims do not match the product

| | |
|---|---|
| Severity | P1 |
| Evidence | Code |
| Category | Trust |
| Size | S |
| Depends on | None |
| Files | src/app/page.tsx:60-72; src/app/layout.tsx |

- **Current behaviour:** "100% Video Demos": 0 of 536 exercises have a demo video. "Medical-safe": see AI-01. "12-week plans": see AI-03.
- **Expected behaviour:** Every claim is true and traceable.
- **Root cause:** Copy written ahead of features.
- **Business impact:** Trust and legal exposure on the first screen.
- **Technical impact:** None.
- **Recommended fix:** Replace with verified facts; add claims to the release checklist.
- **Tests required:** Counts rendered from data.

### UX-03: Dark mode is broken on core screens

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Theming |
| Size | L |
| Depends on | Design system |
| Files | src/app/planner/unified/page.tsx; src/app/profile/page.tsx; src/components/RecoveryHealthComponent.tsx and 18 more |

- **Current behaviour:** 21 files have light surfaces and no dark styles. Planner, profile, recovery and achievements rendered white pages under a dark header; profile values were nearly invisible. The theme is also applied after load.
- **Expected behaviour:** Both themes complete.
- **Root cause:** Colours written per element.
- **Business impact:** Looks unfinished.
- **Technical impact:** Cannot be fixed without tokens.
- **Recommended fix:** Move to semantic tokens; set the theme before first paint.
- **Tests required:** Screenshots of every page in both themes.

### UX-04: Forms are unusable with a screen reader

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Accessibility |
| Size | M |
| Depends on | Design system |
| Files | src/app/settings/page.tsx; src/app/profile/page.tsx; src/components/QuestionnaireForm.tsx; src/components/WorkoutLogger.tsx and others |

- **Current behaviour:** Automated checks found critical unlabelled fields on profile, settings, planner, recovery, workouts, dashboard, exercises and admin. Fields have visible text that is not linked to them.
- **Expected behaviour:** WCAG 2.1 AA.
- **Root cause:** No shared field component.
- **Business impact:** Excludes users; legal risk in some markets.
- **Technical impact:** Automated checks catch only part of the problem.
- **Recommended fix:** One `Field` component with label, hint and error.
- **Tests required:** axe in CI plus keyboard and VoiceOver passes.

### UX-05: No clear next step for returning users

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Navigation |
| Size | L |
| Depends on | Design system |
| Files | src/components/Header.tsx; src/app/dashboard/page.tsx; src/app/today/page.tsx |

- **Current behaviour:** The menu has about 15 equal items. Mobile web has no primary navigation. Dashboard puts profile and AI panels around the workout and runs 8,900 px on a phone.
- **Expected behaviour:** Today's session is first; five destinations.
- **Root cause:** Each feature added a page.
- **Business impact:** Weak habit formation.
- **Technical impact:** Duplicate pages: progress and progress-v2, dashboard and today.
- **Recommended fix:** Today, Plan, Train, Progress, Coach; redirect the rest.
- **Tests required:** Task test: start today's workout in two taps.

### UX-06: Admin is unusable on phones

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Admin |
| Size | M |
| Depends on | Design system |
| Files | src/app/admin/layout.tsx; src/components/admin/AdminSidebar.tsx |

- **Current behaviour:** The fixed sidebar takes about two thirds of a 390 px screen and covers the content.
- **Expected behaviour:** Collapsible navigation.
- **Root cause:** Desktop-only layout.
- **Business impact:** Support cannot act on the move.
- **Technical impact:** Content is clipped.
- **Recommended fix:** Drawer below 1024 px; responsive tables.
- **Tests required:** Screenshots at 390, 768 and 1366.

### UX-07: One failed request blanks the Progress page

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Resilience |
| Size | S |
| Depends on | QA-03 |
| Files | src/lib/hooks/useAnalytics.ts; src/app/api/analytics/measurements/route.ts |

- **Current behaviour:** Tested: one 500 replaced the whole page with an error.
- **Expected behaviour:** Each panel fails alone with retry.
- **Root cause:** `Promise.all` gates the page.
- **Business impact:** Users think their history is gone.
- **Technical impact:** The trigger is QA-03.
- **Recommended fix:** Independent queries with per-panel states.
- **Tests required:** Fail each request in turn.

### UX-08: Exercise picker renders all 536 exercises

| | |
|---|---|
| Severity | P2 |
| Evidence | Runtime |
| Category | Performance / UX |
| Size | M |
| Depends on | None |
| Files | src/app/workouts/page.tsx:33; src/components/CustomPlannerComponent.tsx:53 |

- **Current behaviour:** The page was 105,076 px tall on a phone and downloads 1.1 MB of JSON (115 KB compressed).
- **Expected behaviour:** Search first, recent items and a virtual list.
- **Root cause:** `limit=1000` and no windowing.
- **Business impact:** Slow and tiring on budget phones.
- **Technical impact:** Large DOM.
- **Recommended fix:** Light list endpoint, server search and windowing.
- **Tests required:** DOM size and interaction time on a mid-range phone profile.

### UX-09: Interaction patterns are inconsistent

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Consistency |
| Size | L |
| Depends on | Design system |
| Files | src/**/*.tsx |

- **Current behaviour:** 56 browser alerts and confirms; 24 empty icon slots; blue and indigo primary buttons; nested main landmarks; no reduced-motion support. The theme setting showed "Light" while dark was active.
- **Expected behaviour:** One component set.
- **Root cause:** No shared UI library.
- **Business impact:** Feels like several products.
- **Technical impact:** Repeated markup.
- **Recommended fix:** Build primitives first and migrate page by page.
- **Tests required:** Lint rule against new raw patterns.

### UX-10: Some text is too faint

| | |
|---|---|
| Severity | P2 |
| Evidence | Runtime |
| Category | Contrast |
| Size | S |
| Depends on | Design system |
| Files | src/app/page.tsx; mobile/src/theme/colors.ts |

- **Current behaviour:** The landing logo is dark on purple. White on purple-500 is 3.96:1. Mobile tertiary text on white is 2.54:1.
- **Expected behaviour:** At least 4.5:1.
- **Root cause:** Colours chosen by eye.
- **Business impact:** Harder to read outdoors.
- **Technical impact:** Fails WCAG AA.
- **Recommended fix:** Adopt the checked tokens.
- **Tests required:** Contrast test on token pairs.
