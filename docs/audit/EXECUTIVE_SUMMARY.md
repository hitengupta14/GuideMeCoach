# Executive summary

> This describes the app before Stage 1. For what has been fixed since, see [Stage 1 status](IMPLEMENTATION_PLAN.md#stage-1-status-21-december-2026).

Commit `32d9602`, December 2026.

## Verdict

**Do not take new paying customers yet.** GuideMeCoach has a wide feature set and a sound base, but payment, workout logging and injury safety each have a serious fault. These can be fixed in the current codebase. A rewrite is not needed.

Overall health: **4 out of 10**. The audit found 74 issues: 9 P0, 36 P1, 27 P2, 2 P3.

## What must be fixed first

| Problem | Effect |
|---|---|
| Failed payment activation is reported as success | A customer can pay and never get access |
| Amount and plan are not checked on activation | The wrong access can be granted |
| Upgrading mid-month leaves AI limits at zero | A new subscriber can be locked out |
| Checkout offers a 7-day trial that does not exist | The customer is charged in full |
| The injury filter removes nothing | Unsuitable exercises can reach injured users |
| Decimal weights such as 22.5 kg cannot be saved | The main daily task fails |
| Web notifications never appear | Users do not see errors or confirmations |

One further payment risk, that activation depends on details Razorpay may not send, needs a test account to confirm.

## Other important findings

- The AI video form check shows an invented score and never analyses the video.
- Support admins can see password hashes and block the top admin.
- Deleting an account leaves pain, soreness and chat records.
- Achievements cannot be earned, and opening a workout counts as finishing it.
- There are no automated tests, and error monitoring never starts.
- The database cannot be rebuilt from its migration files.

## What is worth keeping

The exercise catalog and instructions, ownership checks, admin permissions, duplicate-payment protection, mobile session handling and the shared web and mobile API.

## Recommendation

1. **Stabilise** payments, logging, safety and claims.
2. **Secure** accounts, sessions and health data.
3. **Redesign** around five destinations: Today, Plan, Train, Progress and Coach.
4. **Then** expand AI coaching, devices and engagement.

## Decisions for the owner

1. Sell a prepaid pass, or build a true subscription? *Recommended: prepaid pass now.*
2. How will iOS users pay? *Recommended: no purchase in the iOS app until confirmed.*
3. Who will review exercise safety? *A qualified physiotherapist is needed.*
4. What are the final app name and bundle ids?

## Limits of this audit

Tests used made-up users on a disposable local copy. Live payments, live AI answers, email delivery, physical phones and the production database were not tested. Eight routes failed on Node 26, and the production Node version still needs checking.

## Documents

| Read | For |
|---|---|
| [COMPLETE_APPLICATION_AUDIT.md](COMPLETE_APPLICATION_AUDIT.md) | Scores and all issues |
| [EXISTING_ARCHITECTURE.md](EXISTING_ARCHITECTURE.md) | How the system works, with the API list |
| [FEATURE_INVENTORY.md](FEATURE_INVENTORY.md) | What works and what does not |
| [SECURITY_AUDIT.md](SECURITY_AUDIT.md), [AI_SYSTEM_AUDIT.md](AI_SYSTEM_AUDIT.md), [DATABASE_AUDIT.md](DATABASE_AUDIT.md), [UX_UI_AUDIT.md](UX_UI_AUDIT.md), [PERFORMANCE_AUDIT.md](PERFORMANCE_AUDIT.md) | Detailed findings |
| [REDESIGN_STRATEGY.md](REDESIGN_STRATEGY.md), [DESIGN_SYSTEM_SPECIFICATION.md](DESIGN_SYSTEM_SPECIFICATION.md) | The proposed product |
| [PRODUCT_ROADMAP.md](PRODUCT_ROADMAP.md), [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Order of work |
