# Database audit

## Conclusion

The data model covers the product well. The urgent problem is operational: the migration files cannot recreate the database. That must be fixed first, because weight precision, workout status and payment orders all need schema changes.

## Migration test

| Method, starting empty | Tables | Errors |
|---|---|---|
| `drizzle-kit push` from the schema | 42 | 0 |
| All SQL files in order | 33 | 9 |

Production was not inspected. Its real schema may differ from both, so compare it before any change.

## Safe path to a clean baseline

1. Take a production backup and confirm it restores.
2. Dump the production schema and compare it with `schema.ts`.
3. Resolve differences on a restored copy.
4. Create one baseline migration and mark it as applied in production.
5. Archive the old files. Do not rewrite or delete them.
6. Add a CI job that builds an empty database from migrations and compares it.
7. Replace `db:migrate` with real migrations and block `push` against production.

## Planned changes

Each uses the same order: add, backfill, switch reads, then remove later. Every step before the last can be reversed.

| Change | Migration | Rollback |
|---|---|---|
| Decimal weight and RPE | Widen the column type; existing whole numbers are unchanged | Possible until decimals are stored |
| Session status | Add `started_at` and `status`; backfill; then allow empty `completed_at` | Keep old reads behind a flag |
| Payment orders and events | New tables | Stop writing to them |
| Quotas | Ignore stored limit, drop later | Restore old read |
| Unique rules | Archive duplicates, then add indexes | Drop the index |
| Condition ids | Map old values, keep originals | Read the original column |
| Timestamps with timezone | Convert as UTC during a quiet period | Convert back |
| Hashed refresh tokens | Add hash column, accept both for 30 days | Keep old column until cutover |

Column type changes can lock a table. Measure on a production-sized copy first.

## Indexes to add

| Table | Columns | Serves |
|---|---|---|
| `workout_sets` | `user_id, performed_at` | Records and volume |
| `workout_sets` | `session_id` | Session detail |
| `workout_logs` | `user_id, performed_at` | Plateau analysis |
| `workout_sessions` | `user_id, completed_at` | Streaks and history |
| `payments` | `user_id, created_at` | Billing history |
| `chat_messages` | `conversation_id, created_at` | Chat paging |

Confirm each with a query plan on realistic data.

## Findings

### DB-01: The database cannot be rebuilt from migrations

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Migrations |
| Size | M |
| Depends on | Production backup |
| Files | drizzle/*.sql; drizzle/meta/_journal.json; package.json:14 |

- **Current behaviour:** Tested from empty: 9 errors, 33 tables instead of 42. Missing: entitlements, workout_sets, pain_entries, measurement_entries, weekly_checkins, notification_preferences, app_settings, metrics_counters, email_campaigns. `db:migrate` actually runs `push`.
- **Expected behaviour:** Versioned migrations recreate production.
- **Root cause:** Schema pushed directly; duplicate numbers; journal stops at 0006.
- **Business impact:** No safe way to change the live schema or recover an environment.
- **Technical impact:** Every other data fix depends on this.
- **Recommended fix:** Baseline from a production schema dump, regenerate the journal, use real migrations and forbid `push` in production.
- **Tests required:** CI builds an empty database from migrations and compares it to the schema.

### DB-02: Missing uniqueness rules

| | |
|---|---|
| Severity | P1 |
| Evidence | Code |
| Category | Integrity |
| Size | M |
| Depends on | DB-01 |
| Files | src/db/schema.ts; src/db/schema-mobile.ts |

- **Current behaviour:** No unique rule on favourites, exercise-muscle links, joint data, medical history, achievements or AI quotas.
- **Expected behaviour:** One row per natural key.
- **Root cause:** Constraints never added.
- **Business impact:** Duplicate rewards and quota rows.
- **Technical impact:** Upserts are impossible.
- **Recommended fix:** Deduplicate, then add unique indexes concurrently.
- **Tests required:** Duplicate insert rejected or merged.

### DB-03: Hard delete fails for anyone who has paid

| | |
|---|---|
| Severity | P1 |
| Evidence | Runtime |
| Category | Integrity |
| Size | M |
| Depends on | DB-01, SEC-06 |
| Files | src/app/api/admin/users/[userId]/delete/route.ts; src/db/schema-mobile.ts |

- **Current behaviour:** Tested: 500 from the `payments` foreign key. Videos, wearables, subscriptions and mobile sessions have the same rule.
- **Expected behaviour:** Erasure works and payment records are kept without identity.
- **Root cause:** No delete rule on newer tables.
- **Business impact:** Deletion requests cannot be completed.
- **Technical impact:** Inconsistent delete behaviour.
- **Recommended fix:** Keep payments with a nullable user reference; cascade the rest; share code with SEC-06.
- **Tests required:** Delete a user with rows in every table.

### DB-04: Health and billing facts are stored in more than one place

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Data model |
| Size | L |
| Depends on | DB-01 |
| Files | src/db/schema.ts; src/db/schema-mobile.ts |

- **Current behaviour:** Conditions live in `users` and `user_medical_history`; premium lives in `entitlements` and `users`. Admin totals count the legacy flag.
- **Expected behaviour:** One source for each fact.
- **Root cause:** Features added beside old ones.
- **Business impact:** Screens disagree about the same user.
- **Technical impact:** Sync code in many routes.
- **Recommended fix:** Choose the canonical table, backfill, then read only from it.
- **Tests required:** Reconciliation query returns zero differences.

### DB-05: Timestamps have no timezone and some types are wrong

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Data model |
| Size | M |
| Depends on | DB-01 |
| Files | src/db/schema.ts |

- **Current behaviour:** All times use `timestamp` without zone; `wearable_connections.is_active` is text. In the test database, new users displayed as joined "in about 5 hours".
- **Expected behaviour:** `timestamptz` and boolean.
- **Root cause:** Default column types.
- **Business impact:** Wrong times if server settings change.
- **Technical impact:** Depends on every server using UTC.
- **Recommended fix:** Convert with an explicit UTC cast.
- **Tests required:** Round-trip under a non-UTC database setting.

### DB-06: Index script is partly broken and not in the schema

| | |
|---|---|
| Severity | P2 |
| Evidence | Code |
| Category | Performance |
| Size | S |
| Depends on | DB-01 |
| Files | drizzle/0006_add_performance_indexes.sql; src/db/schema.ts |

- **Current behaviour:** Three statements fail (wrong columns, missing table). Indexes are not declared in the schema, so a pushed database lacks most of them.
- **Expected behaviour:** Indexes declared with the schema.
- **Root cause:** Hand-written SQL.
- **Business impact:** Slower as data grows.
- **Technical impact:** Set and log tables need user-and-date indexes most.
- **Recommended fix:** Declare indexes for sets, logs, sessions, payments and messages.
- **Tests required:** `EXPLAIN` on the main queries with realistic volume.
