# Tasks — spec 078 (schema migration tracking and health comparison)

| # | Task | Files | Done when |
| --- | --- | --- | --- |
| T001 | Write the spec and task list | `specs/078-migration-tracking/spec.md`, `tasks.md` | Chosen approach, DB schema, health contract, security posture, and test plan are documented with disk-derived number `078` |
| T002 | Add the migration tracking table & RPC | `supabase/migrations/20261231000000_schema_migrations_tracking.sql` | `public.schema_migrations` (forced RLS, service_role-only, self-seeded) and `public.get_latest_applied_migration()` (SECURITY DEFINER, `search_path = ''`, service_role-only, reads both `public.schema_migrations` and `supabase_migrations.schema_migrations`) |
| T003 | Extend the RLS verification harness | `supabase/tests/rls-verify.sql` | Section 6 (6a-6c) verifies forced RLS, `anon`/`authenticated` blackout on table and RPC, `service_role` read/write + RPC resolution, and version CHECK constraint |
| T004 | Wire build-time expected migration and `/api/health/db` comparison | `apps/web/next.config.mjs`, `apps/web/src/lib/migrations/tracking.ts`, `apps/web/src/app/api/health/db/route.ts` | `/api/health/db` reports `migrations` (`inSync`, `status`, `expected`, `applied`) and sets `status: "degraded"` on mismatch while keeping connectivity failures at HTTP 500 |
| T005 | Add unit tests and owner verification script | `apps/web/src/lib/migrations/__tests__/tracking.test.ts`, `apps/web/src/app/api/health/db/__tests__/route.test.ts`, `scripts/check-migration-sync.mjs` | Unit tests cover match, behind/ahead/name mismatch, MCP apply-time match, untracked RPC, and error states; helper prints record SQL and exits non-zero on probe mismatch |
| T006 | Update migration docs, changelog, and spec ledger | `supabase/migrations/README.md`, `CHANGELOG.md`, `docs/spec-ledger.md` | Docs explain owner recording/verification; `CHANGELOG.md` has an `[Unreleased]` entry; `docs/spec-ledger.md` records spec `078` |
