# Redesign strategy

A proposal for approval. Nothing here has been built.

## Direction

Make GuideMeCoach the app a person opens at the gym, with one hand free, and trusts. Every screen answers one question: **what should I do next, and why?**

The visual idea is **Chalk & Iron**: dark petrol-graphite surfaces, chalk-white text, one warm marigold action colour, and large numerals for weight and reps. It replaces the current indigo and purple gradients. Colours based on weight plates show load, always with a label.

From the named inspirations we take principles, not looks: glanceable status (Apple Fitness), speed and keyboard care (Linear), plain explanations near money (Stripe) and restraint (Vercel).

## Principles

1. **One next action.** Each main screen has a single primary button.
2. **Log in two taps.** Last time's weight and reps are already filled in.
3. **Show the reason.** Any recommendation says what it is based on.
4. **Honest states.** Loading, empty, offline, failed and locked each have their own design.
5. **Safety before motivation.** Pain always overrides progression.
6. **Accessible by default.** WCAG 2.2 AA is part of "done".

## Structure

Five destinations replace today's spread of pages.

| Destination | Purpose | Absorbs |
|---|---|---|
| **Today** | Session, readiness, weekly goal | `/dashboard`, `/today` |
| **Plan** | Current plan, calendar, builder, history | `/planner/*` |
| **Train** | Logger, exercise library, body map | `/workouts`, `/exercises`, `/body-map`, `/muscles`, `/favorites`, `/tools` |
| **Progress** | Strength, volume, records, recovery, achievements | `/progress`, `/progress-v2`, `/recovery`, `/achievements` |
| **Coach** | Chat, weekly review, form advice | `/chat`, `/ai-insights`, `/ai-features`, `/form-feedback` |

Profile, subscription, devices, nutrition and settings sit in the account menu. Old addresses redirect, so saved links keep working.

Phones use a bottom bar. Desktop puts the same five destinations in the header (the side rail first planned here was dropped; see DESIGN_SYSTEM_SPECIFICATION.md, Navigation). The logger hides navigation so nothing competes with the set being logged.

## Key screens

### Landing

One promise, one button and an interactive sample session built from real catalog data. Remove "100% video demos", the trial and "medical-safe" immediately. Return any claim only when it is true.

### Onboarding

| Step | Asked | Why it is worth asking |
|---|---|---|
| 1 | Goal and experience | Sets the plan type |
| 2 | Days, session length, equipment | Makes the plan practical |
| 3 | Pain or conditions, optional, with consent | Removes unsuitable exercises |
| 4 | Preview the plan | Shows value before payment |

Height, weight and age are asked only when a feature needs them.

### Today

```
Tuesday                                   Week 3 of 8
Lower body A                              about 50 min
[ Start session ]

Why today: your last lower session was 4 days ago.
Change: squat stays at 60 kg. You logged knee pain on Sunday.

This week   2 of 3 sessions
Readiness   Not enough data yet. Log sleep or soreness.
```

### Workout logger

- Current exercise and set fill the screen; previous result sits beside the input.
- Large plus and minus controls step by a sensible plate size; typing also works.
- "Pain" is always visible. It offers stop, reduce or swap.
- Each set saves on the device at once, with a clear sync state.

### Exercise library and detail

Keep the existing instructional content. Add fast search, paging and saved filters. Show a demo only where a real one exists. Add "why this is or is not suitable for me".

### Progress

One headline such as "Squat strength up 5 kg in 6 weeks", then charts. Each panel loads and fails separately. Every chart has a text summary and table.

### Coach

The coach sees the plan, recent sessions and reported pain, and says which it used. Proposed plan changes appear as a before-and-after card that the user accepts or declines.

### Pricing and account

Show the exact charge, what is included, when access ends and whether it renews. Cancellation takes as few steps as purchase.

### Admin

Desktop-first tables that become cards on phones. Start with a "needs attention" list: failed payments, AI errors and content awaiting review.

## Engagement without manipulation

| Use | Avoid |
|---|---|
| Weekly goals with planned rest days | Daily streaks that punish rest |
| Records and milestones from real sets | Points for opening the app |
| A comeback plan after a break | Guilt messages |
| Reminders at chosen times with easy off | Countdown pressure on purchases |
| Optional private challenges | Public body comparisons |

## Product evolution

| Idea | Value | Condition before building |
|---|---|---|
| Rule-based progression | High | Correct sessions and decimal weights |
| Pain-aware swaps | High | Reviewed exercise safety data |
| Weekly review with proposed changes | High | Coach context and validation |
| Form check by video | Uncertain | Prototype against expert-labelled clips; label as general feedback |
| Readiness from devices | Medium | Apple Health and Health Connect on mobile |
| Voice logging | Medium | Evidence that tapping is too slow |
| Social features | Low for now | Retention first |

### Devices

- **Apple Health:** feasible in the iOS app through a native module. Not possible from a website.
- **Health Connect:** the right Android route, replacing Google Fit.
- **Google Fit and Fitbit's current API:** do not invest further. Both are being retired.
- Start with read-only workouts, steps, sleep and resting heart rate, each with separate consent.

## Measuring success

There is no product analytics today, so no baseline exists. Record a baseline first, then set targets.

| Measure | Definition |
|---|---|
| Activation | First completed workout within 7 days of signup |
| Core habit | Users completing their own weekly goal |
| Logging reliability | Sets saved without an error |
| Trust | Share of proposed changes accepted |
| Paid health | Payment to active access, refunds, renewals |
| Safety | Pain reports after recommended sessions |

Do not send health details to an analytics provider.

## Risks

| Risk | Response |
|---|---|
| Redesign hides broken behaviour | Stabilise first |
| Two designs live at once | Move one destination at a time behind a flag |
| Returning users feel lost | Keep redirects and explain the change once |
| Web and mobile drift | Share tokens and vocabulary |
