# Performance audit

## Conclusion

Speed is not the main problem today. Bundles are moderate and the server was quick locally. The risks are lists that grow without limit and an exercise picker that renders everything at once.

## Measurements

Production build on a development Mac, local database, one user with 7 workouts, one request at a time. Median of 15 requests after one warm-up. Use these to compare changes, not to predict production.

| Request | Size | Compressed | Median |
|---|---|---|---|
| Landing page | 33 KB | 6 KB | 8 ms |
| Exercise library page | 116 KB | 12 KB | 26 ms |
| Body map page | 92 KB | 8 KB | 18 ms |
| Exercise list, 20 items | 42 KB | 4 KB | 11 ms |
| **Exercise list, all items** | **1,128 KB** | **115 KB** | **31 ms** |
| Today | under 1 KB | under 1 KB | 5 ms |
| Volume analytics | 1 KB | under 1 KB | 8 ms |
| Workout history | 1 KB | under 1 KB | 7 ms |

Sizes for pages are HTML only.

| Page | First-load JavaScript |
|---|---|
| Shared base | 88 KB |
| Landing | 102 KB |
| Dashboard | 121 KB |
| Chat | 144 KB |
| Planner | 154 KB |
| Progress | 178 KB |

The Workouts page was 105,076 pixels tall on a phone and 34,291 on desktop.

## Not measured

Real-user Web Vitals, cold starts, production database latency, load with many users, AI response time and mobile app start-up. Add real-user measurement once monitoring works.

## Budgets to adopt

| Measure | Target |
|---|---|
| Largest Contentful Paint, 75th percentile mobile | 2.5 s or less |
| Interaction to Next Paint, 75th percentile | 200 ms or less |
| Layout shift | 0.1 or less |
| First-load JavaScript for core pages | 130 KB or less |
| Set saved, visible to user | Immediately, synced in background |
| List responses | 50 items or fewer |

The weight-logging screen matters most: test it on a mid-range Android phone with a poor connection.

### Stage 8 results

Measured on 25 December 2026, with a local production build and an account holding 1,000 workouts, 24,000 sets, 2,000 chat messages and 400 weigh-ins. Pages were loaded in Chrome with a phone profile: 390 px wide, 4× slower CPU, 150 ms round trip, 1.6 Mbps down. These are lab numbers, not 75th-percentile field data.

| Measure | Target | Result | Met |
|---|---|---|---|
| Largest Contentful Paint | 2.5 s or less | 0.82–1.16 s on all nine core pages, signed in, Premium and signed out | Yes |
| Interaction to Next Paint | 200 ms or less | Slowest real click 128 ms (opening exercise filters) | Yes |
| Layout shift | 0.1 or less | 0.000 on every core page | Yes |
| First-load JavaScript, core pages | 130 KB or less | 175–188 KB gzip (was 224–283 KB) | **No** |
| Set saved, visible to user | Immediately | The set shows as saving at once and is queued if offline | Yes |
| List responses | 50 items or fewer | 50 or fewer for every list; the weight chart is a series of up to 180 daily points | Yes |

The JavaScript target is not reachable on Next.js 16 with React 19: React DOM and the Next.js runtime alone are about 120 KB compressed. `npm run check:bundle` enforces 200 KB as a guard against growth and reports the 130 KB target. `npm run check:large-account` repeats the API timing against a local database.

The weight-logging screen was measured on the phone profile only. It still needs a real mid-range Android phone on a poor connection (Stage 9).

## Findings

UX-08 in [UX_UI_AUDIT.md](UX_UI_AUDIT.md) covers the exercise picker, and DB-06 in [DATABASE_AUDIT.md](DATABASE_AUDIT.md) covers indexes.

### PERF-01: Repeated and full-table queries

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | API |
| Size | S |
| Depends on | DB-06 |
| Files | src/app/api/analytics/workout-history/route.ts; src/app/api/analytics/volume/route.ts |

- **Current behaviour:** History runs one query per session. Volume loads every exercise-muscle link on each call.
- **Expected behaviour:** Aggregates in one query.
- **Root cause:** Logic done in JavaScript.
- **Business impact:** Slower pages as users train more.
- **Technical impact:** N+1; `limit` is not capped.
- **Recommended fix:** Join and group in SQL; cap page sizes.
- **Tests required:** Query count assertion with 100 sessions.

### PERF-02: Lists are not paginated

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | API |
| Size | M |
| Depends on | None |
| Files | src/app/api/workouts/sessions/route.ts; src/app/api/chat/messages/route.ts; src/app/api/admin/subscriptions/route.ts |

- **Current behaviour:** All sessions, messages and premium users are returned at once.
- **Expected behaviour:** Cursor pagination.
- **Root cause:** Early simple queries.
- **Business impact:** Degrades with success.
- **Technical impact:** Unbounded responses.
- **Recommended fix:** Shared cursor helper; keep old shape by default.
- **Tests required:** Stable order across pages.

### PERF-03: Data fetching bypasses the cache

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Client |
| Size | M |
| Depends on | None |
| Files | src/hooks/useAIQuota.ts; src/lib/hooks/useAnalytics.ts; src/app/today/page.tsx |

- **Current behaviour:** Several screens use manual fetch effects beside React Query.
- **Expected behaviour:** One data layer.
- **Root cause:** Mixed patterns.
- **Business impact:** Extra spinners.
- **Technical impact:** Duplicate calls and stale data after purchase.
- **Recommended fix:** Move to query hooks with shared keys; invalidate on purchase.
- **Tests required:** Request count per page.

### PERF-04: Progress carries the heaviest bundle

| | |
|---|---|
| Severity | P3 |
| Evidence | Runtime |
| Category | Client |
| Size | S |
| Depends on | Design system |
| Files | src/app/progress/page.tsx |

- **Current behaviour:** 178 KB first-load JavaScript against an 88 KB shared base; planner is 154 KB and chat 144 KB.
- **Expected behaviour:** Charts load when needed.
- **Root cause:** Static chart import.
- **Business impact:** Minor.
- **Technical impact:** Chart library in the initial load.
- **Recommended fix:** Dynamic import; native SVG for small charts.
- **Tests required:** Bundle budget in CI.
