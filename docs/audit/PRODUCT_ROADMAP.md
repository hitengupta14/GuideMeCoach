# Product roadmap

Ordered by user harm, revenue risk and dependency. There are no dates because team size and availability are not known. Sizes: S is a focused change, M spans several files or a migration, L is a project.

## Now: make the promises true (P0)

| ID | Outcome needed | Size | Stage |
|---|---|---|---|
| PAY-01 | A failed activation is acknowledged as success | M | 1 |
| PAY-02 | Upgrading mid-month can leave AI locked | S | 1 |
| PAY-03 | Amount, plan and capture state are not checked | M | 1 |
| PAY-04 | Checkout promises a 7-day free trial that does not exist | S | 1 |
| PAY-05 | Activation depends on order notes reaching the payment event | S | 1 |
| AI-01 | The "medical-safe" filter removes nothing | L | 1 |
| AI-02 | Condition names do not match between the form and the safety rules | M | 1 |
| WRK-01 | Sets with decimal weights or RPE cannot be saved | M | 1 |
| UX-01 | Web notifications never appear | S | 1 |

**Done when:** a test purchase always unlocks access, decimal sets save, no declared condition is silently ignored, and the website makes no untrue claim.

Full exercise safety review takes longer than the code changes. Until it is finished, remove the safety claim and stop generated plans for anyone who declares a condition. Offer general information and suggest professional advice instead.

## Next: make it dependable (P1)

| ID | Outcome needed | Size | Stage |
|---|---|---|---|
| PAY-06 | Refunds, disputes and failed payments are not recorded | M | 7 |
| PAY-07 | There is no renewal, yet the UI behaves as if there is | L | 7 |
| PAY-11 | Razorpay in the iOS app may be rejected by App Review | L | 9 |
| SEC-01 | Support admins receive password hashes | S | 2 |
| SEC-02 | Account pre-hijacking through Google sign-in | S | 2 |
| SEC-03 | Changing a password does not end other sessions | S | 2 |
| SEC-04 | Refresh rotation breaks with two tabs and is not single-use | M | 2 |
| SEC-05 | Refresh tokens are stored in plaintext and sent to browser JavaScript | M | 2 |
| SEC-06 | Deleting an account leaves health data behind | M | 2 |
| SEC-07 | A support admin can block the super admin | S | 2 |
| SEC-08 | Two expensive endpoints are open to anyone | S | 1 |
| SEC-09 | Framework is past end of life and has known advisories | L | 2 |
| AI-03 | The advertised 12-week generator produces empty plans and is unreachable | L | 5 |
| AI-04 | Joint and pain data do not protect the AI plan | M | 1 |
| AI-05 | When AI fails, a user can receive another user's plan | S | 5 |
| AI-06 | AI outages are recorded as successes and charged to the user | S | 5 |
| AI-07 | Adaptive advice is wrong for common users | M | 5 |
| AI-08 | Video form analysis is fake | S | 1 |
| AI-09 | Recovery score ignores pain | M | 6 |
| WRK-02 | Opening a workout counts as completing it | M | 4 |
| WRK-03 | Offline sync can duplicate workouts | M | 4 |
| WRK-04 | Achievements can never be earned | M | 6 |
| DB-01 | The database cannot be rebuilt from migrations | M | 1 |
| DB-02 | Missing uniqueness rules | M | 2 |
| DB-03 | Hard delete fails for anyone who has paid | M | 2 |
| UX-02 | Landing claims do not match the product | S | 1 |
| UX-03 | Dark mode is broken on core screens | L | 4 |
| UX-04 | Forms are unusable with a screen reader | M | 3 |
| UX-05 | No clear next step for returning users | L | 4 |
| UX-06 | Admin is unusable on phones | M | 7 |
| UX-07 | One failed request blanks the Progress page | S | 4 |
| ADM-01 | Email campaigns are unsafe at scale | L | 7 |
| QA-01 | There are no automated tests | L | 1 |
| QA-02 | Error monitoring never starts | S | 1 |
| QA-03 | Eight routes wrap the request in a way that can crash | S | 1 |
| MOB-01 | Store identity is still a placeholder | S | 9 |

**Done when:** key journeys have automated tests, failures raise alerts, the five destinations work in both themes and with a keyboard, and session data is accurate.

## Later: make it better (P2)

| ID | Outcome needed | Size | Stage |
|---|---|---|---|
| PAY-08 | Pricing presentation is inconsistent | M | 7 |
| PAY-09 | Signature comparison is not constant-time | S | 2 |
| PAY-10 | Invoices are not reliable financial documents | M | 7 |
| SEC-10 | Profile update returns token hashes to the account owner | S | 2 |
| SEC-11 | Profile and medical inputs lack schema validation | M | 2 |
| SEC-12 | Account enumeration and weak hashing cost | M | 2 |
| SEC-13 | CSP is loose for scripts and blocks exercise videos | M | 2 |
| SEC-14 | Health details reach logs and caches | S | 2 |
| SEC-15 | A database connection string with a password is committed | S | 2 |
| AI-10 | AI plans hold one week and use little of the profile | L | 5 |
| AI-11 | The coach does not know the user | L | 5 |
| AI-12 | Model output and quota writes are loosely handled | M | 5 |
| WRK-05 | Days and weeks are calculated in server time | M | 6 |
| WRK-06 | Some calculations are wrong | M | 6 |
| DB-04 | Health and billing facts are stored in more than one place | L | 2 |
| DB-05 | Timestamps have no timezone and some types are wrong | M | 2 |
| DB-06 | Index script is partly broken and not in the schema | S | 8 |
| UX-08 | Exercise picker renders all 536 exercises | M | 4 |
| UX-09 | Interaction patterns are inconsistent | L | 3 |
| UX-10 | Some text is too faint | S | 3 |
| PERF-01 | Repeated and full-table queries | S | 8 |
| PERF-02 | Lists are not paginated | M | 8 |
| PERF-03 | Data fetching bypasses the cache | M | 8 |
| ADM-02 | Two settings do nothing | S | 7 |
| ADM-03 | No revenue view and unreliable totals | M | 7 |
| QA-04 | Dead and duplicated code hides real behaviour | M | 2 |
| MOB-02 | Wearable connections are placeholders or built on retiring services | L | 9 |

## Optional (P3)

| ID | Outcome needed | Size | Stage |
|---|---|---|---|
| PERF-04 | Progress carries the heaviest bundle | S | 8 |
| MOB-03 | Mobile lint fails on vendored files and admin ships to everyone | S | 9 |

## New capabilities

Start each only when its condition is met.

| Capability | Priority | Size | Start when |
|---|---|---|---|
| Product analytics without health data | P1 | S | Consent wording is ready |
| Starter plan for free users | P1 | M | Session status is fixed |
| Rule-based progression | P1 | M | Decimals and sessions are correct |
| Pain-aware exercise swaps | P1 | M | Exercise safety data is reviewed |
| Weekly review with proposals | P2 | M | AI gateway and test cases exist |
| Coach that uses user context | P2 | L | Consent and validation exist |
| Apple Health and Health Connect | P2 | L | Core retention is measured |
| Hindi interface | P2 | L | New components hold no fixed text |
| Video form check | P3 | L | A prototype proves accurate enough |
| Voice logging | P3 | M | Research shows a need |
| Social challenges | P3 | L | Weekly retention is healthy |

## Decisions needed

| Decision | Recommendation | Why |
|---|---|---|
| Prepaid pass or true subscription | Prepaid pass now, worded honestly | Matches the code; recurring payments are a larger project |
| iOS payments | No purchase in the iOS app until the route is confirmed | Avoids rejection |
| Exercise safety reviewer | Appoint a qualified physiotherapist | Code cannot supply clinical judgement |
| Free trial | Remove the claim now | It charges in full today |
| App identity | Choose final name and bundle ids | Hard to change after release |

## Not recommended now

- A rewrite or a new framework.
- Microservices or multiple AI agents.
- More Google Fit or Fitbit work on the retiring services.
- New AI features before injury safety works.
- Paid marketing before the P0 list is complete.
