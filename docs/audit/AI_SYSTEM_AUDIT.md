# AI system audit

## Conclusion

The engineering around the model is better than the safety of what it produces. Quotas, caching and a validated planner schema exist. But injury rules have no effect, outages look like success, and one "AI" feature never uses AI. Fix safety before adding any new AI capability.

## Features

| Feature | Uses a model | Grounded in user data | Status |
|---|---|---|---|
| Plan generator | Yes, for the weekly template | Profile; not history or pain | Unsafe for injured users |
| Coach chat | Yes | Very little | Generic |
| Weekly insights | Yes | Workout summaries | Not tested live |
| Adaptive workouts | Yes, with rules as fallback | Recent sessions | Rules give wrong advice |
| Form advice | Yes, text only | User's description | Not tested live |
| Video analysis | **No** | None | Invented result |
| Nutrition | Yes, with formula fallback | Profile | Formula works |

## Injury test results

The real filter was run on all 536 seeded exercises.

| Declared condition | Exercises removed |
|---|---|
| Knee pain | 0 |
| Back pain | 0 |
| Lower back pain | 0 |
| Shoulder pain | 0 |
| Shoulder injury | 0 |
| Hip pain | 0 |
| Hypertension | 0 |

The fallback joint rules flagged 0 of 35 squat and lunge exercises as high knee load. They flagged 2 of 7 hinge exercises as high lower-back load.

These results cover the filter and the deterministic generator. The full AI planner was not run because no key was used. It calls the same filter and the same empty joint table.

## Target design

Keep one model provider and one service. No agents are needed.

```mermaid
flowchart LR
  U[User request] --> S[Safety check in code]
  S -->|red flag| P[Stop and advise professional care]
  S --> C[Context builder]
  C --> L[Eligible exercises only]
  L --> M[Model chooses structure]
  M --> V[Schema and safety validation]
  V -->|pass| R[Result with reasons]
  V -->|fail twice| D[Deterministic plan]
```

Rules for every AI feature:

1. Code decides what is allowed. The model only chooses among allowed options.
2. Missing safety data means exclude, not allow.
3. Validate every structured response.
4. Never charge or cache a failed response.
5. Never reuse one user's output for another.
6. Show why a recommendation was made and let the user decline it.
7. Never diagnose. Red flags such as numbness, chest pain or sudden swelling end the flow with advice to seek care.

## Measuring quality

Build a fixed set of about 60 cases before changing prompts: injury combinations, every schedule length, limited equipment, medical questions, unsafe requests and prompt injection. Launch gate: no safety violations, all output valid, and no empty or repeated training days. Track cost, latency, failure rate and acceptance for each prompt version.

## Findings

### AI-01: The "medical-safe" filter removes nothing

| | |
|---|---|
| Severity | P0 |
| Evidence | Runtime |
| Category | AI safety |
| Size | L |
| Depends on | AI-02, qualified reviewer |
| Files | src/lib/planner/filters.ts:35-67; src/db/seed-data/*; src/app/api/planner/ai-generate/route.ts |

- **Current behaviour:** It only checks `medicalFlags.notRecommendedFor`. None of the 536 seeded exercises has that data. Tested with seven conditions: 0 exclusions each.
- **Expected behaviour:** Unsafe movements are excluded for declared conditions, and the plan fails closed when data is missing.
- **Root cause:** The column was added without data; `avoidMovements` in config is never read.
- **Business impact:** Core marketing claim is false and users with injuries may be harmed.
- **Technical impact:** With matching muscle names, the generator offered back squats, Romanian deadlifts and good mornings to a user with knee and back pain.
- **Recommended fix:** Pull the claim now. Classify every exercise by joint load and contraindication with review by a qualified professional; exclude unclassified exercises for affected users.
- **Tests required:** Table tests per condition; a build check that every approved exercise is classified.

### AI-02: Condition names do not match between the form and the safety rules

| | |
|---|---|
| Severity | P0 |
| Evidence | Code |
| Category | AI safety |
| Size | M |
| Depends on | DB-01 |
| Files | src/components/MedicalConditionsSection.tsx:17-24; src/lib/planner/config.ts; mobile/src/screens/auth/ProfileSetupScreen.tsx |

- **Current behaviour:** The form sends `lower_back_pain`, `elbow_pain`, `wrist_strain`, `hip_issues`, `ankle_problems` and `neck_pain`; none exists in the rules. Mobile accepts free text. Unknown values are skipped silently.
- **Expected behaviour:** One shared list; unknown input is flagged, never ignored.
- **Root cause:** Separate hand-written lists.
- **Business impact:** Users believe they told the app about an injury.
- **Technical impact:** Filtering would still miss these after AI-01 is fixed.
- **Recommended fix:** One shared enum, a data migration for existing values, and an "other" path that triggers conservative defaults.
- **Tests required:** Every form value resolves to a rule.

### AI-03: The advertised 12-week generator produces empty plans and is unreachable

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Planner |
| Size | L |
| Depends on | AI-01 |
| Files | src/app/api/planner/generate/route.ts:70; src/lib/planner/config.ts:170-246 |

- **Current behaviour:** Tested: three profiles returned `success: true` with 0 exercises in 12 weeks. Muscles are passed as "Chest" while splits use "chest"; `back`, `shoulders`, `legs`, `arms` and `core` do not exist at all. No screen calls it.
- **Expected behaviour:** A working deterministic plan for free users and as the AI fallback.
- **Root cause:** Display names used as keys.
- **Business impact:** Landing page and dashboard promise a 12-week plan that free users cannot get.
- **Technical impact:** Dead code that looks alive. Even with names fixed, some days came out empty.
- **Recommended fix:** Rebuild on stable muscle ids with a region map; validate non-empty balanced days; reuse as AI fallback.
- **Tests required:** Every split and level yields non-empty, balanced, safe days.

### AI-04: Joint and pain data do not protect the AI plan

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | AI safety |
| Size | M |
| Depends on | AI-01 |
| Files | src/app/api/planner/ai-generate/route.ts; scripts/seed-joint-involvement.ts |

- **Current behaviour:** The joint table is empty after a normal seed. The optional script's rules flag 0 of 35 squat and lunge exercises and 2 of 7 hinge exercises. `painAreas` is loaded but unused (line 475).
- **Expected behaviour:** Joint data is complete and pain areas affect selection.
- **Root cause:** Plural-name matching and a manual script.
- **Business impact:** Same harm as AI-01.
- **Technical impact:** Filter fails open.
- **Recommended fix:** Fold joint load into the reviewed classification; use pain areas; fail closed.
- **Tests required:** Coverage report and selection tests.

### AI-05: When AI fails, a user can receive another user's plan

| | |
|---|---|
| Severity | P1 |
| Evidence | Code |
| Category | AI privacy |
| Size | S |
| Depends on | AI-03 |
| Files | src/app/api/planner/ai-generate/route.ts:922 |

- **Current behaviour:** The fallback serves a cached plan generated for someone else and returns its raw text.
- **Expected behaviour:** Fall back to a deterministic plan for this user.
- **Root cause:** Cache reused as a resilience layer.
- **Business impact:** Privacy breach; plan built for different injuries.
- **Technical impact:** The other user's profile shaped the content.
- **Recommended fix:** Use AI-03 as fallback; scope cache keys to the user.
- **Tests required:** Force AI failure with two users and assert isolation.

### AI-06: AI outages are recorded as successes and charged to the user

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | AI reliability |
| Size | S |
| Depends on | QA-02 |
| Files | src/lib/ai.ts:71-99; src/app/api/chat/messages/route.ts:231-246; src/app/api/chat/stream/route.ts:136-166 |

- **Current behaviour:** Tested with the provider unreachable: the reply was canned text, one chat credit was used, and admin health showed "1/1 ok". By code reading, the canned reply is also cached for 24 hours.
- **Expected behaviour:** Failures are visible, free and not cached.
- **Root cause:** `generateChatResponse` hides errors.
- **Business impact:** Paying users lose credits to outages.
- **Technical impact:** Monitoring cannot detect an outage.
- **Recommended fix:** Return a typed result; charge and cache only real replies; show a retry state.
- **Tests required:** Provider down, timeout and malformed output.

### AI-07: Adaptive advice is wrong for common users

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | AI trust |
| Size | M |
| Depends on | WRK-02 |
| Files | src/lib/planner/adaptive.ts; src/app/api/workouts/adaptive-recommendations/route.ts; src/app/api/feedback/weekly-checkin/route.ts |

- **Current behaviour:** Tested: no history gives "Workouts feel easy… time to progress" (+10%). A perfect 3-day week gives −20% for "missed workouts". The check-in says volume changed, but no plan is edited.
- **Expected behaviour:** Advice needs enough data, uses the user's own schedule, and is applied or clearly a suggestion.
- **Root cause:** Defaults of 100% completion; four sessions a week hardcoded.
- **Business impact:** Advice contradicts experience and may push beginners too hard.
- **Technical impact:** Decisions based on invented inputs.
- **Recommended fix:** Require minimum data; read planned days; store proposed changes for the user to accept.
- **Tests required:** Zero, low, perfect and overreaching histories.

### AI-08: Video form analysis is fake

| | |
|---|---|
| Severity | P1 |
| Evidence | Code |
| Category | AI trust |
| Size | S |
| Depends on | None |
| Files | src/app/api/v1/video/[id]/analyze/route.ts; mobile/src/screens/video/VideoUploadScreen.tsx |

- **Current behaviour:** The score is hardcoded at 7.5 with invented timestamps; the video is never examined.
- **Expected behaviour:** No analysis until a real one exists.
- **Root cause:** Placeholder shipped as a feature.
- **Business impact:** Misleads users about injury-relevant form.
- **Technical impact:** Stored results are meaningless.
- **Recommended fix:** Disable the feature, mark or remove old results, and keep upload only if a human reviews it.
- **Tests required:** Endpoint returns "unavailable".

### AI-09: Recovery score ignores pain

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Recovery |
| Size | M |
| Depends on | AI-02 |
| Files | src/app/api/recovery/score/route.ts |

- **Current behaviour:** Tested: a new user scores 100 "excellent", and still 100 after logging knee pain 10/10 with numbness. Difficulty is text but compared as a number, so it never counts.
- **Expected behaviour:** Pain and red flags lead the result; no score without data.
- **Root cause:** Pain table was never connected.
- **Business impact:** Encourages training through warning signs.
- **Technical impact:** A precise number without basis.
- **Recommended fix:** Show "not enough data"; let pain override; show professional-care guidance for red flags.
- **Tests required:** Red flag, high pain and no-data cases.

### AI-10: AI plans hold one week and use little of the profile

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | AI quality |
| Size | L |
| Depends on | AI-01, AI-03 |
| Files | src/app/api/planner/ai-generate/route.ts; src/lib/ai.ts:272 |

- **Current behaviour:** One week of data is saved; progression is prose. The catalog is sorted by name and cut to 90, so 376 of 466 candidates never appear in the simulated pool. Training history is unused.
- **Expected behaviour:** Multi-week structured plans from a relevance-ranked shortlist.
- **Root cause:** Token limits handled by truncation.
- **Business impact:** Paid plans feel generic.
- **Technical impact:** Output limit of 1,200 tokens risks truncation for 6–7 days.
- **Recommended fix:** Rank candidates on the server; let AI choose structure; compute progression in code.
- **Tests required:** Golden profiles with schema, variety and safety assertions.

### AI-11: The coach does not know the user

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | AI coach |
| Size | L |
| Depends on | AI-02, WRK-02 |
| Files | src/app/api/chat/messages/route.ts; src/app/api/chat/stream/route.ts |

- **Current behaviour:** Chat context omits injuries, pain, active plan and workouts. There is no message length limit and prompts are unversioned.
- **Expected behaviour:** Grounded answers with safety routing.
- **Root cause:** Chat built as a generic assistant.
- **Business impact:** The flagship paid feature is replaceable by any chatbot.
- **Technical impact:** Safety depends on the model alone.
- **Recommended fix:** Add a compact context builder, red-flag check before the model, versioned prompts and an evaluation set.
- **Tests required:** Evaluation set of injury, medical and injection prompts.

### AI-12: Model output and quota writes are loosely handled

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | AI correctness |
| Size | M |
| Depends on | PAY-02 |
| Files | src/lib/ai.ts:660-1135; src/lib/ai-quota.ts |

- **Current behaviour:** Several features parse JSON without a schema. Quota is read then written, so parallel calls can exceed it. If the quota table is missing, premium becomes unlimited for that process.
- **Expected behaviour:** Validated output and atomic quota.
- **Root cause:** Only the planner was hardened.
- **Business impact:** Cost overruns and broken screens.
- **Technical impact:** Race conditions.
- **Recommended fix:** Validate with Zod; use one conditional UPDATE; fail closed.
- **Tests required:** Parallel requests at the limit; malformed JSON.
