# Existing architecture

Describes the code as of commit `32d9602`. Diagrams show what the code does today, including its gaps.

## Summary

GuideMeCoach is a single Next.js application that serves the website, the admin panel and the API. A separate Expo app for iOS and Android uses the same API. Both share one Postgres database. The overall shape suits a small team and should stay. The problems are in the boundaries inside it: business rules live in route files, there are parallel `user/` and `v1/` APIs, and the database schema has drifted from its migrations.

## Repository structure

| Path | Contents |
|---|---|
| `src/app` | Pages and 138 API route files |
| `src/app/admin` | Admin panel pages |
| `src/components` | Web components; no shared primitive library |
| `src/lib` | Auth, payments, AI, planner and utility modules |
| `src/db` | Drizzle schema (`schema.ts`, `schema-mobile.ts`) and seed catalog |
| `src/middleware.ts` | Page access, profile gate, CSRF and security headers |
| `mobile/src` | Expo app: screens, API client, stores, offline queues |
| `drizzle` | SQL migrations (incomplete, see DB-01) |
| `scripts` | Operational scripts, including the joint-data seeder |
| `*.md` in the root | Older plans; some claims no longer match the code |

## Technology

| Area | In use | Assessment |
|---|---|---|
| Web | Next.js 14.2.35, React 18, TypeScript strict | Keep; upgrade, since version 14 is past end of life |
| Styling | Tailwind 3, headlessui, heroicons, lucide | Keep; add tokens; settle on one icon set |
| Data fetching | React Query 5 plus manual fetch effects | Standardise on React Query |
| Database | Postgres, Drizzle ORM 0.29 | Keep; upgrade for a security fix |
| Auth | `jose` JWT, opaque refresh tokens, Google | Keep the design; fix rotation |
| Payments | Razorpay orders | Keep; add an order record and reconciliation |
| AI | OpenAI SDK, default `gpt-4o-mini` | Keep; put behind one gateway module |
| Email and push | Resend, Expo push | Keep |
| Mobile | Expo 54, React Native 0.81, zustand | Keep |
| Monitoring | Sentry 10 installed, never initialised | Fix (QA-02) |
| Hosting | Vercel with three daily cron jobs | Keep |

## System overview

```mermaid
flowchart LR
  W[Web browser] -->|cookie + CSRF| N[Next.js on Vercel]
  M[Expo app] -->|Bearer token| N
  N --> P[(Postgres)]
  N --> O[OpenAI]
  N --> R[Razorpay]
  N --> E[Resend email]
  N --> X[Expo push]
  N --> S[S3 video upload]
  R -->|webhook| N
  C[Vercel cron] -->|secret| N
```

## Frontend

- Most pages are client components that fetch after load. The exercise library, body map and muscle pages render on the server.
- Providers: theme, React Query, plan context. There is no toast container (UX-01).
- Access control is layered: middleware for pages, `PremiumPageGuard` for display, and server checks in each API route. The server checks are the real protection.
- The mobile app has its own colour files and components. It shares no tokens or types with web.

## Backend

- Route handlers contain most business logic. Shared modules exist for auth, entitlements, quotas and caching.
- Rate limiting and telemetry are opt-in per route.
- Scheduled jobs: subscription expiry (09:00 UTC), reminders (18:00 UTC) and AI cache cleanup (03:00 UTC).

## Database relationships

```mermaid
erDiagram
  users ||--o{ refresh_tokens : has
  users ||--o{ entitlements : has
  users ||--o{ payments : makes
  users ||--o{ subscription_history : has
  users ||--o{ workout_plans : owns
  users ||--o{ workout_sessions : logs
  workout_plans ||--o{ workout_sessions : "may guide"
  workout_sessions ||--o{ workout_logs : contains
  workout_sessions ||--o{ workout_sets : contains
  exercises ||--o{ workout_sets : used_in
  exercises ||--o{ exercise_muscles : targets
  muscle_groups ||--o{ exercise_muscles : grouped_by
  exercises ||--o{ joint_involvement : loads
  users ||--o{ user_medical_history : declares
  users ||--o{ pain_entries : reports
  users ||--o{ soreness_entries : reports
  users ||--o{ measurement_entries : records
  users ||--o{ chat_conversations : starts
  chat_conversations ||--o{ chat_messages : contains
  users ||--o{ ai_usage_quotas : limited_by
  users ||--o{ user_achievements : earns
  achievement_badges ||--o{ user_achievements : awarded_as
  users ||--o{ videos : uploads
  users ||--o{ wearable_connections : links
```

Plans are stored as JSON in `workout_plans`. The schema defines 42 tables.

## Authentication flow

```mermaid
sequenceDiagram
  participant U as Client
  participant A as API
  participant D as Postgres
  U->>A: Email and password, or Google code
  A->>D: Check user and status
  A-->>U: 1-hour access token + 30-day refresh token
  Note over U,A: Web uses cookies. Web JSON also contains the token (SEC-05)
  U->>A: Later request with expired access token
  A->>D: Rotate refresh token (not atomic, SEC-04)
  A-->>U: New token pair
```

Web refreshes inside `/api/auth/session`. Mobile calls `/api/auth/refresh` and queues parallel requests behind one refresh.

## AI plan flow

```mermaid
flowchart TD
  A[Profile and form] --> B[Quota and cache check]
  B --> C[Load catalog and filter]
  C --> D[Injury filter: removes nothing today, AI-01]
  D --> E[Model returns a weekly template]
  E --> F[Server picks exercises]
  F --> G[Save one-week plan]
  E -->|failure| H[Cached plan, possibly another user's, AI-05]
```

## Payment flow

```mermaid
sequenceDiagram
  participant U as User
  participant A as API
  participant R as Razorpay
  U->>A: Choose plan
  A->>R: Create order with notes
  A-->>U: Order id
  U->>R: Pay
  R-->>U: Signed result
  U->>A: Verify signature (grants nothing)
  R->>A: Webhook
  A->>A: Grant from notes without checking the amount (PAY-03)
  Note over A,R: Errors still return 200, so no retry (PAY-01)
```

Granting access only from the webhook is a sound choice. It needs an order record, retries and reconciliation around it.

## Deployment

- Vercel builds from the repository. CI runs lint, build, smoke checks and mobile checks on Node 20.
- No Node version is pinned for production. There is no documented staging environment, rollback or restore procedure.
- Production schema changes use `drizzle-kit push`.
- Mobile uses EAS with default build profiles and empty submit settings.

## Third-party services

| Service | Used for | Data sent | Note |
|---|---|---|---|
| OpenAI | Plans, chat, insights, nutrition | Profile, conditions, chat text | Needs consent wording and a retention review |
| Razorpay | Payments | Name, email, amount | Webhook fixes needed |
| Google | Sign-in, Fit | Identity, activity | Fit API deprecated in 2026 |
| Fitbit | Activity | OAuth tokens | Google lists a November 2026 shutdown |
| Resend | Email | Address and content | No unsubscribe on campaigns |
| Expo | Push | Device token | Working code; not tested on devices |
| AWS S3 | Video | User videos | Deletion gap (SEC-06) |
| Sentry | Errors | None today | Not initialised |

## API inventory

Generated from source. "Access" is detected from code and describes the first check in the file. "Callers" counts files in each client that contain the endpoint's path, so a parent path can also match its children.

| Endpoint | Methods | Access | Web callers | Mobile callers |
|---|---|---|---|---|
| `/api/account/delete` | POST | Signed in | 1 | 0 |
| `/api/admin/activity-logs` | GET | Admin | 1 | 1 |
| `/api/admin/admin-users` | GET | Admin | 0 | 1 |
| `/api/admin/ai-logs` | GET | Admin | 1 | 1 |
| `/api/admin/ai-monitoring/stats` | GET | Admin | 0 | 1 |
| `/api/admin/analytics/ai-requests` | GET | Admin | 1 | 1 |
| `/api/admin/analytics/user-growth` | GET | Admin | 1 | 1 |
| `/api/admin/analytics/workouts` | GET | Admin | 1 | 1 |
| `/api/admin/audit-logs` | GET | Admin | 0 | 1 |
| `/api/admin/dashboard/stats` | GET | Admin | 0 | 1 |
| `/api/admin/debug/status` | GET | Admin | 0 | 0 |
| `/api/admin/emails/campaigns` | GET, POST | Admin | 1 | 1 |
| `/api/admin/exercises/[id]/approve` | PATCH | Admin | 1 | 1 |
| `/api/admin/exercises` | GET | Admin | 1 | 1 |
| `/api/admin/metrics` | GET | Admin | 0 | 1 |
| `/api/admin/settings` | GET, PUT | Admin | 1 | 1 |
| `/api/admin/subscriptions` | GET | Admin | 0 | 1 |
| `/api/admin/system/health` | GET | Admin | 1 | 1 |
| `/api/admin/users/[userId]/block` | DELETE, POST | Admin | 3 | 1 |
| `/api/admin/users/[userId]/cancel-subscription` | POST | Admin | 3 | 1 |
| `/api/admin/users/[userId]/delete` | POST | Admin | 3 | 1 |
| `/api/admin/users/[userId]/grant-subscription` | POST | Admin | 3 | 1 |
| `/api/admin/users/[userId]` | GET | Admin | 3 | 1 |
| `/api/admin/users/[userId]/verify-email` | POST | Admin | 3 | 1 |
| `/api/admin/users` | GET | Admin | 3 | 1 |
| `/api/analytics/ai-insights` | GET | Signed in | 1 | 1 |
| `/api/analytics/e1rm` | GET | Signed in | 1 | 0 |
| `/api/analytics/email-insights` | POST | Signed in | 1 | 0 |
| `/api/analytics/exercise-performance` | GET | Signed in | 0 | 0 |
| `/api/analytics/measurements` | GET, POST | Signed in | 1 | 0 |
| `/api/analytics/monthly-summary` | GET | Signed in | 1 | 0 |
| `/api/analytics/plateau` | GET | Signed in | 1 | 1 |
| `/api/analytics/progress` | GET | Signed in | 0 | 3 |
| `/api/analytics/prs` | GET | Signed in | 1 | 0 |
| `/api/analytics/streak` | GET | Signed in | 1 | 0 |
| `/api/analytics/volume` | GET | Signed in | 1 | 0 |
| `/api/analytics/workout-history` | GET | Signed in | 1 | 0 |
| `/api/auth/callback/google` | GET | No check detected | 0 | 0 |
| `/api/auth/change-password` | POST | Signed in | 1 | 1 |
| `/api/auth/csrf` | GET | No check detected | 1 | 0 |
| `/api/auth/google` | POST | No check detected | 2 | 2 |
| `/api/auth/google/start` | GET | No check detected | 2 | 0 |
| `/api/auth/login` | POST | No check detected | 1 | 1 |
| `/api/auth/logout` | POST | Signed in | 1 | 1 |
| `/api/auth/refresh` | POST | No check detected | 0 | 1 |
| `/api/auth/resend-verification` | POST | No check detected | 2 | 0 |
| `/api/auth/reset-password` | POST, PUT | No check detected | 1 | 0 |
| `/api/auth/session` | GET | Signed in | 3 | 0 |
| `/api/auth/sessions` | DELETE, GET | Signed in | 0 | 0 |
| `/api/auth/signup` | POST | No check detected | 1 | 1 |
| `/api/auth/verify` | GET | No check detected | 1 | 0 |
| `/api/badges/check` | GET, POST | Signed in | 1 | 2 |
| `/api/chat/conversations` | GET, POST | Signed in | 1 | 1 |
| `/api/chat/messages` | GET, POST | Signed in | 1 | 1 |
| `/api/chat/stream` | POST | Signed in | 1 | 0 |
| `/api/cron/ai-cache-cleanup` | GET | Cron secret | 0 | 0 |
| `/api/cron/daily-reminders` | GET | Cron secret | 0 | 0 |
| `/api/cron/subscription-expiry` | GET | Cron secret | 0 | 0 |
| `/api/engagement/achievements` | GET | Signed in | 1 | 1 |
| `/api/engagement/calendar` | GET | Signed in | 1 | 1 |
| `/api/engagement/profile-completion` | GET, POST | Signed in | 2 | 1 |
| `/api/engagement/reminders` | GET, POST | Signed in | 0 | 0 |
| `/api/exercises/[id]/alternatives` | GET | No check detected | 11 | 4 |
| `/api/exercises/[id]` | DELETE, GET, PATCH | Admin | 11 | 4 |
| `/api/exercises/ai-recommendations` | GET | Signed in | 0 | 0 |
| `/api/exercises/filter` | POST | No check detected | 1 | 0 |
| `/api/exercises/form-consultation/stream` | POST | Signed in | 1 | 0 |
| `/api/exercises/form-feedback` | POST | Signed in | 1 | 1 |
| `/api/exercises/joint-involvement` | GET, POST | No check detected | 0 | 0 |
| `/api/exercises/recommendations` | GET, POST | Signed in | 2 | 0 |
| `/api/exercises` | GET, POST | Admin | 11 | 4 |
| `/api/export/user-data` | GET | Signed in | 1 | 0 |
| `/api/export/workouts` | POST | Signed in | 1 | 0 |
| `/api/feedback/weekly-checkin/history` | GET | Signed in | 1 | 0 |
| `/api/feedback/weekly-checkin` | POST | Signed in | 1 | 0 |
| `/api/health` | GET | No check detected | 0 | 3 |
| `/api/muscles/[id]/exercises` | GET | No check detected | 0 | 1 |
| `/api/muscles` | GET | No check detected | 0 | 1 |
| `/api/notifications/preferences` | GET, POST | Signed in | 1 | 0 |
| `/api/notifications/register` | POST | Signed in | 0 | 1 |
| `/api/notifications/unregister` | POST | Signed in | 0 | 1 |
| `/api/nutrition/guidance` | GET, POST | Signed in | 1 | 1 |
| `/api/planner/ai-generate` | POST | Signed in | 2 | 2 |
| `/api/planner/extract-and-save-exercises` | POST | Signed in | 0 | 0 |
| `/api/planner/generate` | POST | No check detected | 2 | 2 |
| `/api/planner/location-switch` | POST | Signed in | 0 | 0 |
| `/api/planner/pain-aware-adjustment` | POST | Signed in | 0 | 0 |
| `/api/planner/plans/[planId]` | DELETE, GET, PATCH | Signed in | 6 | 1 |
| `/api/planner/plans` | GET, POST | Signed in | 6 | 1 |
| `/api/planner/progressive-overload` | POST | Signed in | 0 | 0 |
| `/api/planner/safe-exercises` | POST | No check detected | 0 | 0 |
| `/api/planner/templates` | GET, POST | Signed in | 0 | 0 |
| `/api/recovery/pain` | GET, POST | Signed in | 2 | 0 |
| `/api/recovery/rest-days` | GET | Signed in | 1 | 1 |
| `/api/recovery/score` | GET | Signed in | 1 | 1 |
| `/api/recovery/soreness` | GET, POST | Signed in | 1 | 1 |
| `/api/recovery/warmup-cooldown` | POST | Signed in | 1 | 1 |
| `/api/today` | GET | Signed in | 1 | 2 |
| `/api/user/profile` | GET, PUT | Signed in | 0 | 0 |
| `/api/user/quotas` | GET | Signed in | 1 | 1 |
| `/api/user/subscription/cancel` | POST | Signed in | 1 | 0 |
| `/api/user/subscription/resume` | POST | Signed in | 0 | 0 |
| `/api/user/subscription/status` | GET | Signed in | 2 | 0 |
| `/api/users/[userId]/favorites` | DELETE, GET, POST | Signed in | 5 | 3 |
| `/api/users/[userId]/filtered-exercises` | GET | Signed in | 5 | 3 |
| `/api/users/[userId]/medical-history` | GET, POST | Signed in | 5 | 3 |
| `/api/users/[userId]/profile` | GET, PUT | Signed in | 5 | 3 |
| `/api/users/nutrition-guidance` | GET, POST | Signed in | 0 | 0 |
| `/api/users/profile` | GET, PUT | Signed in | 0 | 2 |
| `/api/v1/auth/google` | POST | No check detected | 0 | 0 |
| `/api/v1/auth/login` | POST | No check detected | 0 | 0 |
| `/api/v1/auth/me` | GET | Signed in | 0 | 2 |
| `/api/v1/auth/signup` | POST | No check detected | 0 | 0 |
| `/api/v1/client-errors` | POST | Signed in | 0 | 1 |
| `/api/v1/subscription/cancel` | POST | Signed in | 0 | 1 |
| `/api/v1/subscription/create` | POST | Signed in | 1 | 2 |
| `/api/v1/subscription/history` | GET | Signed in | 0 | 1 |
| `/api/v1/subscription/invoices/[paymentId]` | GET | Signed in | 0 | 1 |
| `/api/v1/subscription/payments/[paymentId]` | GET | Signed in | 0 | 1 |
| `/api/v1/subscription/payments` | GET | Signed in | 0 | 1 |
| `/api/v1/subscription/resume` | POST | Signed in | 0 | 1 |
| `/api/v1/subscription/status` | GET | Signed in | 0 | 1 |
| `/api/v1/subscription/verify` | POST | Signed in | 1 | 1 |
| `/api/v1/video/[id]/analyze` | POST | Signed in | 0 | 1 |
| `/api/v1/video/[id]` | GET | Signed in | 0 | 1 |
| `/api/v1/video/upload` | POST | Signed in | 0 | 1 |
| `/api/v1/wearables/connect` | POST | Signed in | 2 | 1 |
| `/api/v1/wearables/connections` | GET | Signed in | 0 | 1 |
| `/api/v1/wearables/data` | GET | Signed in | 0 | 1 |
| `/api/v1/wearables/disconnect` | POST | Signed in | 0 | 1 |
| `/api/v1/wearables/sync` | POST | Signed in | 0 | 1 |
| `/api/webhooks/razorpay` | POST | Webhook signature | 0 | 0 |
| `/api/workouts/adaptive-recommendations` | GET | Signed in | 1 | 0 |
| `/api/workouts/logs` | GET, POST, PUT | Signed in | 3 | 1 |
| `/api/workouts/sessions/[id]` | GET, PUT | Signed in | 3 | 1 |
| `/api/workouts/sessions` | GET, POST | Signed in | 3 | 1 |
| `/api/workouts/sets` | GET, POST | Signed in | 2 | 1 |
| `/api/workouts/swap-options` | GET | Signed in | 1 | 0 |
