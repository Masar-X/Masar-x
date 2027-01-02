# supabase/migrations — baseline doctrine

## The chain is APPEND-ONLY from the baseline

`20261031000000_baseline.sql` is a full schema snapshot of the production
database (project `jcufigozkhxazjbwhjjm`) generated on **2026-10-31** from the
production catalogs (not hand-written, not pg_dump — see its header and
`specs/031-migration-consolidation/tools/` for the exact generator scripts).
`20261031000001_storage_buckets.sql` adds the storage-bucket rows that a
schema dump cannot carry.

A fresh environment (local dev, a new Supabase project, CI) is built as:

1. apply every file in this directory, in lexical order (the Supabase
   migration runner / `supabase db reset` does exactly this);
2. done — the result is byte-for-byte the production schema (verified:
   see `specs/031-migration-consolidation/verification.md`).

## Rules

1. **Never edit an applied migration.** The baseline describes production;
   changing it makes the chain lie. Fix forward with a new migration.
2. **New migrations are timestamp-prefixed**, and the file name must start
   with the exact version recorded in the production migration ledger, e.g.
   `20261105090000_add_x.sql` when the ledger row is
   `20261105090000 add_x` (the `supabase-masarx` MCP `apply_migration` writes
   that row — always apply production changes through it, never by hand).
3. **Do not reintroduce the old numbered chain.** It is archived under
   `supabase/migrations-archive/numbered-chain-001-019/` for archaeology only:
   it could not rebuild production (hard breaks at 010–013, ~30 production
   tables had no DDL in it at all).
4. **SECURITY DEFINER functions revoke `PUBLIC` and `anon`.** Postgres grants
   `EXECUTE` on a new function to `PUBLIC` by default, and a revoke that names
   only `anon` leaves that inherited grant in place, so a signed-out caller
   keeps reaching the body. Every SECURITY DEFINER function ships, in the
   migration that creates it, with `REVOKE ALL ON FUNCTION ... FROM PUBLIC,
   anon;` followed by the explicit grants it needs. A function that really must
   be callable while signed out gets a written-out `GRANT ... TO anon`, so the
   exception is reviewable rather than implicit. `supabase/tests/rls-verify.sql`
   block 3.13 fails `db-verify` when this is missed.
   A policy that applies to `anon` (no `TO` clause, or `TO anon`) must not call
   a SECURITY DEFINER helper unless that helper is granted to `anon`: the policy
   expression runs as the caller, so an anon request would fail with 42501
   instead of returning no rows. Block 3.13 reads schema `public` only, which is
   the only schema PostgREST exposes today; a second exposed schema needs the
   same sweep written for it.

## Withdrawn seed migrations (spec 043)

The four real-exam seed migrations timestamped 2026-11-03 were **withdrawn
from this repository on 2026-11-11** (copyright — see
`specs/043-seed-data-purge/spec.md`; a history rewrite removed them from
every commit). Their production ledger rows were deleted the same day, and
`20261111090000_withdraw_real_exam_seed.sql` documents the withdrawal.

Consequences:

- A fresh environment replaying this directory reproduces the production
  **schema** but not the exam seed data — the seeded quizzes exist only in
  the production database (kept there by owner decision).
- The chain remains append-only: keep timestamping forward from the last
  applied version.
- On 2026-11-19 the prod-only seeded rows got their first data migration:
  `20261119215921_strip_real_suffix_quiz_metadata.sql` strips the
  "(حقيقي)" title suffix and replaces the internal build-note text inside
  the JSON description envelopes with a neutral Arabic line. It matches
  nothing on a fresh replay (no seed data) and stays for chain parity.

## Rebuilding and verifying

With any PostgreSQL 17 instance (local, docker, portable):

```bash
psql "$DB_URL" -v ON_ERROR_STOP=1 \
  -c "create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;"
psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/20261031000000_baseline.sql
psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/20261031000001_storage_buckets.sql
psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls-verify.sql
```

On a real Supabase project the two `create role` lines are unnecessary (the
platform provides the roles). The exact harness used for verification,
including the auth-schema prelude and seed fixtures, lives in
`specs/031-migration-consolidation/tools/`.

## Verifying production sync (#554)

`20261231000100_schema_migrations_tracking.sql` adds `public.schema_migrations`
and a `service_role`-only RPC `public.get_latest_applied_migration()` that reads
the highest recorded version across both `public.schema_migrations` and
Supabase's native `supabase_migrations.schema_migrations` ledger.

At build time, `apps/web/next.config.mjs` bakes the highest `YYYYMMDDHHMMSS_*.sql`
filename from this directory into the web build. `GET /api/health/db` (gated by
`HEALTH_CHECK_SECRET`) compares that expected migration against
`public.get_latest_applied_migration()` and returns a `migrations` object
(`inSync`, `status`, `expected`, `applied`), flipping the top-level `status`
from `"healthy"` to `"degraded"` whenever the deployed database is behind or
untracked.

Owner verification commands:

```bash
# Print the repo's expected latest migration and the SQL to record a hand-applied SQL Editor deploy:
node scripts/check-migration-sync.mjs

# Probe a deployed environment (exits 0 only when migrations.inSync === true):
HEALTH_CHECK_SECRET=... node scripts/check-migration-sync.mjs --url https://masarx.vercel.app
```

When migrations are applied through Supabase MCP `apply_migration` or
`supabase db push`, Supabase records them in
`supabase_migrations.schema_migrations` automatically and no extra `INSERT` is
needed. When a migration is applied manually via the SQL Editor, run the
idempotent `INSERT INTO public.schema_migrations` statement printed by
`node scripts/check-migration-sync.mjs`.

## Regenerating types

The `Database` type in `packages/shared/src/types/database.ts` is generated
from the production schema (`supabase gen types typescript --linked`, or the
Supabase MCP `generate_typescript_types`). Do not hand-edit it.
