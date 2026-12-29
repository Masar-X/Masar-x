# Tasks — spec 077 (term-scoped subject overrides)

| # | Task | Files | Done when |
| --- | --- | --- | --- |
| T001 | Write the spec and this task list | `specs/077-term-subject-overrides/spec.md`, `tasks.md` | The design, access rules, out-of-scope boundary and test plan are stated and the number is disk-derived |
| T002 | Add the migration | `supabase/migrations/20261227120000_student_subject_overrides.sql` | Table, unique key on user+subject+academic year+semester, check constraints (including tag-only-for-add), the two indexes, RLS enabled and forced, one own-row policy per operation, explicit revokes from `PUBLIC` and `anon`, and a grant to `authenticated` only — `service_role` is deliberately not granted, because the baseline grants that role object by object, no server path reads this table, and the subjects surfaces read as `authenticated` |
| T003 | Extend the RLS harness | `supabase/tests/rls-verify.sql` | Section 4 (4a-4d) asserts the anon posture, the rejected duplicate term key, the two-sided own-row scope against a second account, and the anonymous blackout |
| T004 | Record the spec in the ledger | `docs/spec-ledger.md` | One row for 077, added from a branch based on current `main` |
| T005 | Verify on a disposable database | CI `db-verify` job | The chain applies cleanly and `rls-verify.sql` passes with the Section 4 notices |
