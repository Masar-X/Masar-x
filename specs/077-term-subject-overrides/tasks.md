# Tasks — spec 077 (term-scoped subject overrides)

| # | Task | Files | Done when |
| --- | --- | --- | --- |
| T001 | Write the spec and this task list | `specs/077-term-subject-overrides/spec.md`, `tasks.md` | The design, access rules, out-of-scope boundary and test plan are stated and the number is disk-derived |
| T002 | Add the migration | `supabase/migrations/20261227082500_term_subject_overrides.sql` | Table, composite key on user+subject+term, check constraints, `subject_id` index, RLS enabled and forced, one own-row policy per operation, explicit revokes from `PUBLIC` and `anon`, grants to `authenticated` and `service_role` |
| T003 | Extend the RLS harness | `supabase/tests/rls-verify.sql` | Section 3.13 asserts the anon posture, the two-sided own-row scope, the rejected cross-user insert, the rejected duplicate term key and the rejected action value |
| T004 | Record the spec in the ledger | `docs/spec-ledger.md` | One row for 077, added from a branch based on current `main` |
| T005 | Verify on a disposable database | CI `db-verify` job | The chain applies cleanly and `rls-verify.sql` passes with section 3.13 notices |
