# Feature inventory

A feature counts as working only if it was run or its full path was traced in code. Having a screen is not enough.

**Evidence:** *Tested* means run against a disposable copy of the app and database. *Read* means traced in code only.

| Status | Meaning |
|---|---|
| Working | Does what it says |
| Defective | Built, but gives wrong results or fails in normal use |
| Partial | Some of the journey is missing |
| Mock | Shows invented results |
| Backend only | No screen uses it |
| Dead | Nothing uses it |
| Needs validation | Depends on a live service that was not available |

## Account

| Feature | Status | Evidence | Notes |
|---|---|---|---|
| Email login | Working | Tested | Sessions break across tabs (SEC-04) |
| Signup and email verification | Needs validation | Read | Real email not sent |
| Google login | Needs validation | Read | Account linking flaw (SEC-02) |
| Password reset | Needs validation | Read | Sessions survive a reset (SEC-03) |
| Change password | Defective | Tested | Old sessions continue (SEC-03) |
| Profile and onboarding | Partial | Read | Input not validated; conditions do not match the rules |
| Account deletion | Defective | Tested | Health and chat data remain (SEC-06) |
| Data export | Partial | Read | Pain, weight, set-by-set and video data are not in the tables it imports |

## Exercises and planning

| Feature | Status | Evidence | Notes |
|---|---|---|---|
| Exercise library, search and filters | Working | Tested | 536 exercises; no demo videos |
| Exercise detail and alternatives | Working | Tested | Good instructional content |
| Body map and muscle pages | Working | Tested | Pages returned normally; interaction not tested |
| Injury-aware filtering | Defective | Tested | Removes nothing (AI-01) |
| Custom planner | Working | Read | Screen rendered; saving was not tested |
| AI planner | Needs validation | Read | No AI key used; safety gaps confirmed separately |
| 12-week generator | Dead | Tested | Returns empty plans and has no screen (AI-03) |
| Plan templates, location switch, overload, pain adjustment APIs | Backend only | Read | No screen calls them |
| Plan history and activation | Working | Read | |

## Training

| Feature | Status | Evidence | Notes |
|---|---|---|---|
| Today screen | Partial | Tested | Empty state rendered; progress depends on faulty session data |
| Workout logger (web) | Defective | Tested | Decimal weights fail (WRK-01) |
| Workout logger (mobile) | Defective | Read | Sends decimals to the same API |
| Offline logging (web) | Partial | Read | Failed decimal items stay queued |
| Offline logging (mobile) | Defective | Read | Can create duplicates (WRK-03) |
| Rest timer | Working | Read | |
| Workout summary | Needs validation | Read | |

## Progress and wellbeing

| Feature | Status | Evidence | Notes |
|---|---|---|---|
| Personal records, strength estimate, volume | Partial | Tested | Endpoints return data; accuracy depends on WRK-01 |
| Streaks | Defective | Tested | Counts workouts that were only opened |
| Progress page | Defective | Tested | Blank on one failed request; seen on Node 26 |
| Achievements | Defective | Tested | Cannot be earned (WRK-04) |
| Recovery score | Defective | Tested | Ignores pain (AI-09) |
| Pain and soreness logging | Working | Tested | Saved, but barely used |
| Weekly check-in | Partial | Read | Claims changes that are not made |
| Adaptive workouts | Defective | Tested | Wrong advice for common cases |
| Nutrition guidance (formula) | Working | Tested | Screen rendered; figures not clinically reviewed |
| Nutrition guidance (AI) | Needs validation | Read | |

## AI and devices

| Feature | Status | Evidence | Notes |
|---|---|---|---|
| AI chat | Partial | Tested | No user context; outages cost credits |
| Form advice (text) | Needs validation | Read | |
| Video form analysis | Mock | Read | Invented score (AI-08) |
| Fitbit and Google Fit | Needs validation | Read | Built on retiring services |
| Apple Health | Mock | Read | Saves a random id, syncs nothing |

## Subscription

| Feature | Status | Evidence | Notes |
|---|---|---|---|
| Pricing page | Defective | Tested | False trial and inconsistent savings |
| Checkout | Needs validation | Read | Needs a Razorpay test account |
| Activation by webhook | Defective | Tested | Works in the normal case; failures are lost |
| Duplicate webhook protection | Working | Tested | Same payment applied once |
| Quotas | Defective | Tested | Locked after a mid-month upgrade |
| Cancel and resume | Partial | Read | Changes history only |
| Auto-renewal | Planned | Read | Not built |
| Invoices | Defective | Read | Units and rupee symbol |

## Admin

| Feature | Status | Evidence | Notes |
|---|---|---|---|
| Role checks on admin APIs | Working | Tested | Non-admin blocked; every route has a check |
| User management | Defective | Tested | Exposes hashes; no role hierarchy |
| Grant or cancel premium | Working | Read | Refund option does nothing |
| Exercise editing and approval | Working | Read | Safety data needs a place here |
| Dashboard and analytics | Partial | Tested | No revenue; inflated activity |
| Email campaigns | Partial | Read | Unsafe at scale |
| System health | Defective | Tested | Reports AI healthy during an outage |
| Settings | Partial | Read | Two settings unused |
| Audit log | Working | Tested | Records blocks correctly |

## Unused or superseded

`subscriptions` table, `subscription-helpers.ts`, `exercise-filtering.ts`, `medical-history.ts`, `adjust-volume.ts`, `planner/validation.ts`, `PremiumFeatureGuard.tsx`, `ProgressTracker.tsx`, `planner/client.tsx`, and the `/progress-v2` duplicate. Nothing should be removed until tests cover the live paths.
