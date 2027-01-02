# Spec 078 — Schema migration tracking and health comparison

**Type:** spec first, then a database migration, health-probe extension, and verification helper. No UI or i18n changes.
**Branch:** `feat/554-migration-tracking` carries the spec, migration, health-probe comparison, owner verification helper, unit tests, `rls-verify.sql` coverage, and ledger row.
**Refs:** issue #554 · `supabase/migrations/README.md` (baseline doctrine & ledger rules) · `apps/web/src/app/api/health/db/route.ts` · `docs/agents/references/10-spec-first.md` · `docs/spec-ledger.md`
**Numbering:** derived from disk on `main` (`714bd34d`): `specs/` ended at `077-term-subject-overrides`, so this spec takes **078**; `scripts/check-spec-prefixes.mjs` stays green.

---

## 1. Context & problem statement

SQL migrations merge to `main` under `supabase/migrations/` (`YYYYMMDDHHMMSS_<name>.sql`). CI's `db-verify` job proves the chain applies cleanly from scratch on a disposable `postgres:17`, but web/desktop release builds do not run migrations — production migrations are applied by the owner outside CI (via Supabase MCP `apply_migration`, Supabase CLI, or SQL Editor).

Nothing compares which migration the deployed Supabase project has actually applied against what the deployed web build expects. A feature can merge, pass CI, deploy to Vercel, and stay silently broken in production until a runtime query hits a missing table or RPC (as observed on 2026-12-29 when `student_effective_subjects` was missing in production while `20261227130000_student_effective_subjects.sql` was already on `main`).

### Chosen approach (and why)

Issue #554 names three options: (1) a recorded-version table, (2) a `/api/health/db` field comparing applied vs expected latest migration, or (3) a migration-ordering convention.

This spec combines **(1) and (2)** — a repo-owned `public.schema_migrations` table paired with a `service_role`-only RPC (`public.get_latest_applied_migration()`) that reads **both** `public.schema_migrations` and Supabase's native `supabase_migrations.schema_migrations` ledger, surfaced in `/api/health/db` against the build-time expected latest migration:

- **Zero extra manual step for MCP / CLI applies.** When the owner applies a migration through Supabase MCP `apply_migration` or `supabase db push`, Supabase automatically writes to `supabase_migrations.schema_migrations`. Reading that ledger automatically removes human-memory drift.
- **Explicit recording still works for SQL Editor hand-applies.** `public.schema_migrations` lets an owner record hand-applied SQL Editor migrations (and self-seeds on replay so vanilla `postgres:17` environments like CI `db-verify` work identically).
- **Immediate day-one signal.** Even before `20261231000100_schema_migrations_tracking.sql` is applied to production, `/api/health/db` reports `status: "degraded"` and `migrations.inSync: false` (`reason: "tracking_not_installed"`) while preserving `database: "connected"`.
- **No expanded attack surface.** `/api/health/db` already fails closed in production without `HEALTH_CHECK_SECRET`; both the table and the RPC revoke all privileges from `PUBLIC`, `anon`, and `authenticated` and grant access to `service_role` only.

## 2. Architecture & design

### 2.1 Database migration (`supabase/migrations/20261231000100_schema_migrations_tracking.sql`)

1. **Table `public.schema_migrations`**:
   - `version text primary key` (`check (version ~ '^[0-9]{14}$')`)
   - `name text not null` (`check (char_length(trim(name)) > 0)`)
   - `applied_at timestamptz not null default now()`
   - RLS enabled **and forced** (`enable row level security` + `force row level security`), zero client policies, explicit `revoke all ... from public, anon, authenticated`, `grant select, insert, update ... to service_role`.
   - Self-seeds `('20261231000100', 'schema_migrations_tracking')` with `on conflict (version) do nothing`.

2. **Function `public.get_latest_applied_migration()`**:
   - `returns table (version text, name text, source text)`, `language plpgsql stable security definer set search_path = ''`.
   - Reads the highest `version` from `public.schema_migrations`.
   - Reads the highest 14-digit `version` (and `name`) from `supabase_migrations.schema_migrations` when `pg_catalog.to_regclass('supabase_migrations.schema_migrations')` is non-null, guarded with `EXCEPTION` handlers (`undefined_column`, `insufficient_privilege`, `undefined_table`, `invalid_schema_name`) so vanilla Postgres and restricted environments degrade cleanly.
   - Returns the highest version across both ledgers (on tie, prefers `public.schema_migrations`).
   - Explicit `revoke all on function ... from public, anon, authenticated;` and `grant execute ... to service_role;` (satisfies `rls-verify.sql` block 3.13).

### 2.2 Build-time expected migration + runtime helper

- **`apps/web/next.config.mjs`**: at build/dev config evaluation, scans `../../supabase/migrations/*.sql` matching `/^(\d{14})_(.+)\.sql$/`, picks the lexically highest version, and injects `MASARX_EXPECTED_MIGRATION_VERSION`, `MASARX_EXPECTED_MIGRATION_NAME`, and `MASARX_EXPECTED_MIGRATION_FILE` via `nextConfig.env`. This ensures Vercel serverless lambdas and Electron standalone bundles always carry the exact latest repo migration with zero manual manifest file to drift.
- **`apps/web/src/lib/migrations/tracking.ts`**:
  - `parseMigrationFilename`, `findLatestMigrationFromFilenames`, `readLatestMigrationFromDir`, `getExpectedLatestMigration` (reads build-inlined env first, falls back to walking up to `supabase/migrations` on disk for local tests/dev).
  - `normalizeAppliedMigrationRow` & `isMissingTrackingRpcError` (`PGRST202` / `42883`).
  - `compareMigrationState(expected, applied)` returning `MigrationHealthReport`:
    - `in_sync` (`inSync: true`): exact version match with empty or matching name, **or** `applied.version > expected.version` with exact matching `name` (accounts for Supabase MCP `apply_migration` stamping wall-clock UTC apply time >= repo filename timestamp).
    - `behind` (`inSync: false`): `applied.version < expected.version`.
    - `ahead` (`inSync: false`): `applied.version > expected.version` with a different or empty name.
    - `mismatch` (`inSync: false`): `applied.version === expected.version` with a non-empty conflicting name.
    - `untracked` (`inSync: false`): tracking RPC missing (`tracking_not_installed`) or both ledgers empty (`no_migrations_recorded`).
    - `error` / `unknown` (`inSync: false`): unexpected RPC error or missing expected metadata.

### 2.3 Health probe (`apps/web/src/app/api/health/db/route.ts`)

- Authorization (`isAuthorized`) and the `profiles` reachability probe stay unchanged.
- Connectivity failure continues returning HTTP `500`, `status: "unhealthy"`, `database: "disconnected"`.
- When `profiles` succeeds (`database: "connected"`), calls `admin.rpc("get_latest_applied_migration")` and attaches `migrations: MigrationHealthReport` to the HTTP `200` JSON payload.
- Top-level `status` is `"healthy"` when `migrations.inSync === true` and `"degraded"` when `migrations.inSync === false` so reachability monitors see HTTP 200 while semantic monitors immediately flag drift.

### 2.4 Owner verification helper (`scripts/check-migration-sync.mjs`)

- Zero-dependency Node ESM script.
- Without `--url`: prints the repo's expected latest migration and the idempotent SQL `INSERT` for hand-applied SQL Editor deploys.
- With `--url <base-url>` (using `HEALTH_CHECK_SECRET` from env when set): probes `<base-url>/api/health/db`, prints expected vs applied vs status, and exits `0` iff `migrations.inSync === true` (`1` otherwise).

### 2.5 Out of scope

- Applying migrations to production or tenant Supabase projects (stays owner-owned; no production credentials enter the repo).
- Retroactively fixing missing historical migrations (e.g. `student_effective_subjects`).

## 3. Behavior preservation & regression strategy

- `/api/health/db` auth matrix (`isAuthorized`: fail-closed in production without secret, loopback-only without secret outside production, constant-time bearer comparison) is untouched and remains fully covered by existing tests.
- `/api/health/db` connectivity failure path (`profiles` error or thrown admin client) remains HTTP `500` with `status: "unhealthy"` and `database: "disconnected"`.
- Existing `rls-verify.sql` Sections 1–5 and `rpc-verify.sql` Sections 1–4 remain untouched and must pass in CI `db-verify`.

## 4. Test specification

1. **Unit tests (`apps/web/src/lib/migrations/__tests__/tracking.test.ts`)**:
   - Filename parsing, lexical latest selection, non-SQL / malformed file ignoring.
   - `compareMigrationState` across all outcomes: exact `in_sync`, exact with empty applied name, MCP apply-time `in_sync` (later version + matching name), `behind` mismatch, `ahead` mismatch, same-version name `mismatch`, `untracked` (`no_migrations_recorded`), and `unknown` (`expected_migration_unavailable`).
   - `normalizeAppliedMigrationRow` (array, single object, empty array, invalid payload) and `isMissingTrackingRpcError` (`PGRST202`, `42883`, unrelated errors).
   - `getExpectedLatestMigration` env precedence and disk fallback against the real `supabase/migrations/` directory.
2. **Route unit tests (`apps/web/src/app/api/health/db/__tests__/route.test.ts`)**:
   - Existing `isAuthorized` matrix and connectivity failure tests preserved.
   - Connected + `in_sync` -> HTTP 200, `status: "healthy"`, `migrations.inSync === true`.
   - Connected + `behind` mismatch -> HTTP 200, `status: "degraded"`, `migrations.inSync === false`, `migrations.status === "behind"`.
   - Connected + MCP apply-time match -> HTTP 200, `status: "healthy"`, `migrations.inSync === true`.
   - Connected + missing tracking RPC (`PGRST202`) -> HTTP 200, `status: "degraded"`, `migrations.status === "untracked"`, `migrations.reason === "tracking_not_installed"`.
   - Connected + unexpected RPC error -> HTTP 200, `status: "degraded"`, `migrations.status === "error"`.
3. **Database RLS harness (`supabase/tests/rls-verify.sql` Section 6)**:
   - 6a: `public.schema_migrations` has RLS enabled & forced, zero grants for `anon`/`authenticated`, `service_role` grants present; `public.get_latest_applied_migration()` is `SECURITY DEFINER`, revoked from `anon`/`authenticated`, granted to `service_role`.
   - 6b: `anon` and `authenticated` cannot read `public.schema_migrations` or execute `public.get_latest_applied_migration()`.
   - 6c: `service_role` reads the seeded tracking row via RPC, sees a newer inserted row via RPC, and invalid version formats fail the CHECK constraint.

## 5. Atomic execution plan

1. `docs(spec): 078 schema migration tracking and health comparison` — spec + tasks + ledger row.
2. `feat(db): add schema_migrations table and get_latest_applied_migration rpc (#554)` — migration SQL + `rls-verify.sql` Section 6 + `supabase/migrations/README.md`.
3. `feat(web): report migration sync status in /api/health/db (#554)` — `next.config.mjs` build-time env, `tracking.ts`, `route.ts`, `scripts/check-migration-sync.mjs`, unit tests, and `CHANGELOG.md`.
