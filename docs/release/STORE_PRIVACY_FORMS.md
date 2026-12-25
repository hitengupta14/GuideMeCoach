# Store privacy forms: draft answers

Drafted on 25 December 2026 from the code, for the App Store "App Privacy" section and the Google Play "Data safety" form. The account owner submits these, and should check them against [the privacy policy](../../src/app/privacy/page.tsx) and with legal counsel. Answers marked **Decide** need the owner's call.

## What the phone app collects

| Data | Where it comes from in the app | Linked to the person | Purpose |
|---|---|---|---|
| Name, email | Sign-up, Google sign-in | Yes | Account |
| Health: medical conditions, pain areas, pain and soreness notes | Profile, recovery check-ins | Yes | Safe plans and coach answers |
| Fitness: workouts, sets, plans, body measurements, weekly check-ins | Logging and planning | Yes | The app's core features |
| Messages to the AI coach | Coach chat | Yes | Coach answers |
| Photos or videos | Form-check uploads (camera, photo library) | Yes | Form check |
| Purchase history | Premium passes bought on the website or Android | Yes | Premium access and receipts |
| User ID | The account | Yes | Account |
| Push token | If notifications are allowed | Yes | Reminders |
| Crash and error reports | `services/error-reporting.ts` sends them to our server | Yes (the request is signed in) | Fixing problems |

Not collected: precise location, contacts, browsing or search history, advertising identifiers. There are no advertising or analytics libraries in the app. Nothing is used for tracking across other companies' apps.

The server works out the country of a connection to show prices in rupees or dollars. The iPhone app shows no prices and does not ask for them, so the iPhone app does not collect location. The Android app does ask: **Decide** whether to declare "Approximate location" on Google Play. It is derived from the connection, not from the phone's location services.

## App Store: App Privacy

- **Data used to track you:** none.
- **Data linked to you:**
  - Contact Info: Name, Email Address.
  - Health & Fitness: Health, Fitness.
  - User Content: Photos or Videos, Other User Content (coach messages).
  - Purchases: Purchase History.
  - Identifiers: User ID.
  - Diagnostics: Crash Data, Other Diagnostic Data.
- **Purpose for each:** App Functionality. Diagnostics: App Functionality.
- **Push token: Decide.** Apple does not treat a token used only to deliver notifications as a Device ID, so it is not listed above.
- **Privacy policy URL:** https://guidemecoach.com/privacy (check it is the live address).
- **Account deletion:** in the app, under More → Settings → Delete account (guideline 5.1.1(v)).

## Google Play: Data safety

- **Collected:**
  - Personal info: Name, Email address, User IDs.
  - Health and fitness: Health info, Fitness info.
  - Messages: Other in-app messages.
  - Photos and videos: Photos, Videos.
  - Financial info: Purchase history.
  - App info and performance: Crash logs, Diagnostics.
  - Device or other IDs: Decide (push token).
  - Approximate location: Decide (see above).
- **Shared:** none. Supabase, Vercel, OpenAI, Razorpay, Resend, Sentry, Google and Expo act as service providers, which Google does not count as sharing. List them in the privacy policy, as it now does.
- **Processing is required** for: account, health and fitness, and purchase history. **Optional:** photos and videos, coach messages, push token.
- **Encrypted in transit:** yes (HTTPS only).
- **People can ask for their data to be deleted:** yes, in the app (Settings → Delete account) and on the website (Settings → Delete account).
- **Payments:** Razorpay processes card and UPI details. The app never receives them.

## Health data

Both stores treat health data carefully:

- The app gives general fitness guidance. It does not diagnose, and says so on the medical disclaimer screen and in the AI answers.
- Health inputs are sent to OpenAI only to generate the answer or plan the person asked for. The privacy policy says so.
- Google Play's Health apps declaration form will likely be needed for a fitness app with health inputs. **Decide** the category with the form in front of you.
