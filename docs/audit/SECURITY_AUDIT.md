# Security and privacy audit

## Conclusion

Basic access control is sound: users could not read each other's data in any case tested. The main risks are in session handling, Google account linking, admin data exposure and incomplete deletion of health data. No evidence of an actual breach was looked for or found; this was a code and behaviour review.

## Priorities

1. Stop sending password hashes to admins (SEC-01).
2. Close the Google linking flaw (SEC-02).
3. End other sessions when a password changes (SEC-03).
4. Protect or remove the two open endpoints (SEC-08).
5. Add admin role hierarchy (SEC-07).
6. Make deletion remove health data (SEC-06).

## Controls reviewed

| Control | Result |
|---|---|
| User data ownership | Pass on tested routes: profile, medical history, favourites, filtered exercises, workout sessions |
| Admin permission checks | Present on every admin route; role hierarchy missing |
| CSRF | Checked for cookie requests that change data |
| SQL injection | Drizzle parameters used; library upgrade needed for an identifier-escaping advisory |
| Webhook signature | Enforced; invalid signature refused |
| Cron endpoints | Secret required |
| Password storage | Salted and slow; cost should increase |
| Wearable tokens | Encrypted |
| Error monitoring | Not working (QA-02) |
| Secrets in the repository | One local connection string (SEC-15) |

## Privacy

The app holds injuries, conditions, pain reports, body measurements and chat. Treat all of it as sensitive. Before launch, document what is stored, why, for how long, and which providers receive it. Ask for clear consent before sending health details to an AI provider. A legal adviser should confirm duties under India's data protection law and those of any other launch market.

## Findings

### SEC-01: Support admins receive password hashes

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Authorization |
| Size | S |
| Depends on | None |
| Files | src/app/api/admin/users/[userId]/route.ts:16-52 |

- **Current behaviour:** The endpoint returns the whole user row. Tested as `support_admin`: `passwordHash` present, along with verification and reset token fields.
- **Expected behaviour:** An explicit list of safe fields.
- **Root cause:** `select()` returned directly to the client.
- **Business impact:** A compromised support account becomes a credential leak.
- **Technical impact:** Offline cracking of hashes.
- **Recommended fix:** Select safe columns; add a shared `toAdminUser` mapper; test that no key matches hash or token.
- **Tests required:** Snapshot of response keys for every admin role.

### SEC-02: Account pre-hijacking through Google sign-in

| | |
|---|---|
| Severity | P1 |
| Evidence | Code |
| Category | Authentication |
| Size | S |
| Depends on | None |
| Files | src/app/api/auth/callback/google/route.ts; src/app/api/auth/google/route.ts; src/app/api/v1/auth/google/route.ts |

- **Current behaviour:** Someone can sign up with a victim's email and a password. When the victim later uses Google, the account is verified and the attacker's password still works.
- **Expected behaviour:** Linking to an unverified account clears its password and sessions.
- **Root cause:** Email match alone triggers linking.
- **Business impact:** Silent account takeover with access to health data.
- **Technical impact:** The attacker keeps long-term access.
- **Recommended fix:** On first Google link to an unverified account, null the password and revoke all tokens.
- **Tests required:** Pre-register, link Google, then assert the old password fails.

### SEC-03: Changing a password does not end other sessions

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Sessions |
| Size | S |
| Depends on | None |
| Files | src/app/api/auth/change-password/route.ts; src/app/api/auth/reset-password/route.ts |

- **Current behaviour:** Tested: after a password change, the old refresh token still returned 200.
- **Expected behaviour:** All other sessions are revoked.
- **Root cause:** Neither route calls `revokeAllUserTokens`.
- **Business impact:** A victim cannot evict an attacker.
- **Technical impact:** 30-day tokens survive; change-password has no rate limit of its own.
- **Recommended fix:** Revoke all tokens, reissue for the current device, add rate limits and shared password rules.
- **Tests required:** Two devices; change on one; the other must fail to refresh.

### SEC-04: Refresh rotation breaks with two tabs and is not single-use

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Sessions |
| Size | M |
| Depends on | DB-01 |
| Files | src/lib/refresh-token.ts; src/app/api/auth/session/route.ts |

- **Current behaviour:** Tested both ways. A second tab using the previous token got 401 and all of the user's tokens were revoked. Three simultaneous refreshes each got their own valid token.
- **Expected behaviour:** Atomic rotation with a short grace window.
- **Root cause:** Read, revoke and insert are separate statements.
- **Business impact:** Unexplained logouts for real users.
- **Technical impact:** Reuse detection both misfires and can be bypassed.
- **Recommended fix:** Rotate in one conditional UPDATE inside a transaction; return the same successor for about 30 seconds.
- **Tests required:** Concurrent, staggered and genuine-replay cases.

### SEC-05: Refresh tokens are stored in plaintext and sent to browser JavaScript

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Sessions |
| Size | M |
| Depends on | SEC-04 |
| Files | src/lib/refresh-token.ts; src/app/api/auth/login/route.ts:167; src/app/api/auth/google/route.ts:165 |

- **Current behaviour:** Tested: the database value equals the token, and web login returns it in the JSON body.
- **Expected behaviour:** Only a hash is stored; web receives it in the httpOnly cookie only.
- **Root cause:** One response shape serves web and mobile.
- **Business impact:** A database leak exposes every live session.
- **Technical impact:** Any XSS can read a 30-day credential.
- **Recommended fix:** Store SHA-256; return tokens in JSON only to declared mobile clients; migrate by accepting both for 30 days.
- **Tests required:** Old tokens still work during migration; web JSON has no token.

### SEC-06: Deleting an account leaves health data behind

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Privacy |
| Size | M |
| Depends on | DB-04 |
| Files | src/app/api/account/delete/route.ts |

- **Current behaviour:** Tested: soreness, pain and chat rows remained linked to the user id after deletion. By code reading, medical history, measurements, videos and wearable tokens remain too.
- **Expected behaviour:** Health and chat data are erased; only legally required payment records stay.
- **Root cause:** Only the `users` row is anonymised.
- **Business impact:** Breaks the promise of deletion and raises privacy-law exposure.
- **Technical impact:** Orphaned sensitive data.
- **Recommended fix:** Delete health, chat, video and wearable rows in the transaction; revoke provider tokens; document retention.
- **Tests required:** Seed every user table, delete, then assert only retained tables have rows.

### SEC-07: A support admin can block the super admin

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Authorization |
| Size | S |
| Depends on | None |
| Files | src/app/api/admin/users/[userId]/block/route.ts; src/app/api/admin/users/[userId]/delete/route.ts |

- **Current behaviour:** Tested: `support_admin` blocked a `super_admin` account. Soft delete has no role check either.
- **Expected behaviour:** Admins cannot act on equal or higher roles.
- **Root cause:** Permission is checked, the target's role is not.
- **Business impact:** One low-trust account can lock out the owner.
- **Technical impact:** Privilege boundary missing.
- **Recommended fix:** Add a shared `assertCanActOn(actor, target)` to all user actions.
- **Tests required:** Role matrix for block, delete, grant and cancel.

### SEC-08: Two expensive endpoints are open to anyone

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | API exposure |
| Size | S |
| Depends on | None |
| Files | src/app/api/planner/generate/route.ts; src/app/api/planner/safe-exercises/route.ts |

- **Current behaviour:** No login and no rate limit; `generate` loads three full tables per call.
- **Expected behaviour:** Session and rate limit, or removal.
- **Root cause:** Auth was never added.
- **Business impact:** Cheap way to load the database.
- **Technical impact:** Both have no reachable UI; `safe-exercises` also returned 500 when tested.
- **Recommended fix:** Remove or protect; see AI-03.
- **Tests required:** Anonymous call returns 401 or 404.

### SEC-09: Framework is past end of life and has known advisories

| | |
|---|---|
| Severity | P1 |
| Evidence | Code |
| Category | Dependencies |
| Size | L |
| Depends on | QA-01 |
| Files | package.json; package-lock.json; mobile/package.json |

- **Current behaviour:** Next 14.2.35 is outside the Next.js support policy. `npm audit` reports 62 web (3 critical, 27 high) and 79 mobile (4 critical, 32 high) findings, many in build tools.
- **Expected behaviour:** Supported framework and a triaged audit.
- **Root cause:** No dependency maintenance process.
- **Business impact:** Growing exposure without patches.
- **Technical impact:** Not every advisory is reachable; each needs triage.
- **Recommended fix:** Patch what is non-breaking now; plan Next 14 to 16 as its own stage; upgrade drizzle-orm past 0.45.2.
- **Tests required:** Full regression suite before and after.

### SEC-10: Profile update returns token hashes to the account owner

| | |
|---|---|
| Severity | P2 |
| Evidence | Runtime |
| Category | API exposure |
| Size | S |
| Depends on | SEC-01 |
| Files | src/app/api/users/[userId]/profile/route.ts:142 |

- **Current behaviour:** Tested: the response contained the password-reset token hash. Only `passwordHash` is removed.
- **Expected behaviour:** Safe fields only.
- **Root cause:** Deny-list rather than allow-list.
- **Business impact:** Low: own account only.
- **Technical impact:** Sensitive values reach client caches.
- **Recommended fix:** Use the same allow-list as SEC-01.
- **Tests required:** Response key snapshot.

### SEC-11: Profile and medical inputs lack schema validation

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Validation |
| Size | M |
| Depends on | AI-02 |
| Files | src/app/api/users/profile/route.ts; src/app/api/users/[userId]/medical-history/route.ts |

- **Current behaviour:** Values are taken from the request body without a schema.
- **Expected behaviour:** Zod schemas shared with the forms.
- **Root cause:** Validation added route by route.
- **Business impact:** Bad data drives safety logic.
- **Technical impact:** Type and range errors reach the database.
- **Recommended fix:** Add shared schemas with ranges and known condition IDs.
- **Tests required:** Invalid, boundary and unknown values.

### SEC-12: Account enumeration and weak hashing cost

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Authentication |
| Size | M |
| Depends on | None |
| Files | src/app/api/auth/login/route.ts; src/app/api/auth/signup/route.ts; src/lib/auth.ts:20; src/lib/rate-limit.ts |

- **Current behaviour:** Login reveals unverified or blocked status before checking the password; signup returns 409. PBKDF2-SHA512 uses 100,000 iterations. The limiter keys on IP, which can affect shared mobile networks.
- **Expected behaviour:** Generic responses, stronger cost, and limits by account and IP.
- **Root cause:** Incremental additions.
- **Business impact:** Targeted phishing; legitimate users rate-limited.
- **Technical impact:** Cheaper offline cracking.
- **Recommended fix:** Check the password first; raise cost and rehash on login; add a per-account limiter.
- **Tests required:** Timing and message parity.

### SEC-13: CSP is loose for scripts and blocks exercise videos

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Headers |
| Size | M |
| Depends on | None |
| Files | src/middleware.ts (CSP and Permissions-Policy) |

- **Current behaviour:** `script-src` allows `unsafe-inline`; `connect-src` allows any https host. `frame-src` (tested) allows only self and Razorpay, so YouTube embeds cannot load. `payment=()` may affect some checkout methods.
- **Expected behaviour:** Nonce-based scripts, listed hosts, YouTube allowed where used.
- **Root cause:** Policy written before videos.
- **Business impact:** Videos would appear broken in production.
- **Technical impact:** XSS defence is weak.
- **Recommended fix:** Add nonces; list hosts; allow `youtube-nocookie.com`; test Razorpay methods.
- **Tests required:** Browser test for video and checkout under the production CSP.

### SEC-14: Health details reach logs and caches

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Privacy |
| Size | S |
| Depends on | SEC-06 |
| Files | src/app/api/planner/ai-generate/route.ts:649; src/lib/ai-cache.ts |

- **Current behaviour:** Medical conditions are logged; profile and chat text is stored in cache metadata.
- **Expected behaviour:** No health data in logs; caches keyed by hash.
- **Root cause:** Debug logging kept.
- **Business impact:** Sensitive data spreads beyond its table.
- **Technical impact:** Harder deletion and access control.
- **Recommended fix:** Log counts only; drop metadata; purge existing rows.
- **Tests required:** Log-capture test with a known condition.

### SEC-15: A database connection string with a password is committed

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Secrets |
| Size | S |
| Depends on | None |
| Files | drizzle.config.ts |

- **Current behaviour:** A fallback local connection string is hardcoded. The value is not repeated here.
- **Expected behaviour:** No credentials in the repository.
- **Root cause:** Convenience fallback.
- **Business impact:** Low if local only.
- **Technical impact:** It stays in git history.
- **Recommended fix:** Remove the fallback and change that password if it is used anywhere.
- **Tests required:** Secret scan in CI.
