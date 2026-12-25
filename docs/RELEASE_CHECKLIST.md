# Release checklist

The Stage 9 exit: this list is signed off, with no open P0 and no unaccepted P1. Prepared on 25 December 2026, with stages 1 to 9 committed locally and **not deployed**.

Status: **Done** (checked, evidence linked), **Owner** (needs an account, a device or a decision only the owner has), **Open** (work left).

## Audit findings

| | |
|---|---|
| P0 findings | 9 of 9 fixed. None open. |
| P1 findings | 36 of 36 fixed in code (stages 1 to 9). Two still need owner steps before a store release: PAY-11 needs the store review itself, and MOB-01 needs the ids registered (below). |
| Accepted gaps | AI-08: video form analysis is switched off and says so, rather than built. The 130 KB JavaScript target (PERF-04): 175–188 KB, as low as Next.js 16 allows without a rewrite ([PERFORMANCE_AUDIT.md](audit/PERFORMANCE_AUDIT.md#stage-8-results)). |

## Before deploying the website

| Item | Status | Notes |
|---|---|---|
| Fresh backup | Owner | `npm run db:backup`. Then `npm run drill:restore -- <backup> <local Postgres URL>` to rehearse. |
| Restore drill | Done | The 25 December backup: 45 tables and 2,284 rows restored in 0.3 s, every count matching its manifest. |
| Rollback drill | Done | Migrations 0009–0013 applied to that copy and undone, newest first; structure and rows matched a fresh restore exactly. |
| Migrations 0009–0013 | Owner | Applied on start-up. Additive. Notes in [DEPLOYMENT.md](DEPLOYMENT.md). |
| Razorpay settings | Owner | International payments and USD; extra webhook events ([Stage 7 notes](DEPLOYMENT.md#stage-7-migrations-0010-to-0012)). |
| `ENABLE_WEARABLES` | Owner | In Vercel it must be unset or anything but `"true"`. The old example file said `"true"`. |
| `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`, Sentry DSNs | Owner | Check in Vercel. |
| Load test | Done | 50 signed-in visitors for 60 s on a local production build: 226 requests a second, p95 361 ms, no errors (`npm run check:load`). Production adds the network to Supabase, so treat these as a floor for comparing releases. |
| Large-account performance | Done | Five of six budgets met ([PERFORMANCE_AUDIT.md](audit/PERFORMANCE_AUDIT.md#stage-8-results)). |
| Automated tests | Done | `npm test`: all pass (see the Stage 9 status). |
| First real payments | Owner | One rupee and one dollar payment, then compare Admin → Billing with Razorpay for that day. |

## Before submitting the phone app

| Item | Status | Notes |
|---|---|---|
| No buying on iPhone (PAY-11) | Done | No prices, buy buttons or links on iOS; Pricing and Checkout are replaced even from a link. Guarded by `tests/ios-purchase.test.ts`. |
| Razorpay SDK out of the iPhone build | Open (recommended) | The SDK is unused on iOS but still linked. Remove it with `react-native.config.js` (`ios: null` for `react-native-razorpay`) and `pod install` on a Mac, then build on a device. |
| Store identity (MOB-01) | Done in code; Owner | `com.guidemecoach.app`, name GuideMeCoach. Register the id in App Store Connect and Play Console; add the App Store Connect app id to `eas.json` → `submit.production.ios`. |
| Google sign-in on the phone | Owner | OAuth clients are tied to the old id. Make iOS and Android clients for `com.guidemecoach.app` (Android needs the signing certificate's SHA-1) and set `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` and `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` for the build. |
| Push notifications | Owner | Run `eas credentials` for the new id so EAS creates the APNs key and FCM setup. |
| Account deletion in the app | Done | Settings → Delete account (Apple 5.1.1(v)). |
| Admin out of store builds (MOB-03) | Done | `EXPO_PUBLIC_INCLUDE_ADMIN=0` in the production profile; checked in an Android export. |
| Phone lint | Done | 0 errors. |
| Wearables hidden (MOB-02) | Done | Web and phone; disconnect still works. Production has no connections. |
| Store privacy forms | Owner | Draft answers: [release/STORE_PRIVACY_FORMS.md](release/STORE_PRIVACY_FORMS.md). |
| Device testing | **Open** | Not done: no physical devices were used. At least one iPhone and one mid-range Android on a slow connection, covering sign-up, profile, logging a workout offline and online, Today, Progress, chat, Premium status, and Delete account. Android only: a test Razorpay payment. |
| Screen-reader testing | **Open** | Not done. The web pages pass axe checks, which find about a third of problems. Test VoiceOver on iPhone, TalkBack on Android, and VoiceOver with Safari on the website, on the same flows. |

## Policies and support

| Item | Status | Notes |
|---|---|---|
| Privacy policy and terms match the app | Done | Data collected, providers (including OpenAI receiving health inputs), deletion, prepaid passes, refunds, AI limits. Web and phone. |
| Legal review | **Owner** | Both pages still say they need review by counsel. India's DPDP Act applies; the stores ask for a policy URL. |
| Alert owners | Owner | Fill in the names and set up the five missing alerts: [release/ALERTS.md](release/ALERTS.md). |
| Support guide | Done | [release/SUPPORT_GUIDE.md](release/SUPPORT_GUIDE.md). |
| Support inbox | Owner | Emails point to support@guidemecoach.com. Check it receives mail. |

## Not part of this release

- Live evaluation of the AI coach with the real model (Stage 5): needs the owner's approval and key.
- Wearables: hidden until rebuilt.
- Video form analysis: switched off.

## Sign-off

| Role | Name | Date |
|---|---|---|
| Owner | | |
