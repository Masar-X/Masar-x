# Spec 077 — Term-scoped subject overrides

**Type:** spec first, then a database migration. No app code, no i18n, no UI in this spec.
**Branch:** `feat/528-term-subject-overrides` carries the spec, the migration, the db-verify coverage and the ledger row.
**Refs:** issue #528 · spec [074-student-progress-numbers](../074-student-progress-numbers/spec.md) (the term catalog it reads against) · issue #532 (the anon EXECUTE posture the revokes follow) · `docs/agents/references/10-spec-first.md` (anatomy) · `docs/spec-ledger.md`
**Numbering:** derived from disk on `main` (`0e77262`): `specs/` ended at `076-agent-guidance`, so this spec takes **077**; `scripts/check-spec-prefixes.mjs` stays green. `076` mentions `077` in prose as the eventual home of a grading-engine spec; that spec was never drafted and numbering is disk-derived, so this one takes 077 and the grading spec takes the next free number when it is written.

---

## 1. Context & problem statement

A student's subjects come from their cohort: the catalog filtered by the level and semester recorded on their profile. That is the right default and the wrong rule. Real students take a summer course, retake one subject, or need a subject hidden because it does not apply to them this term, and there is nowhere to record any of that today.

Two designs were considered.

1. **Materialize each student's subject list** when their cohort changes. Rejected: it copies the catalog into per-user rows, drifts the moment the catalog or the cohort changes, and destroys the difference between "not in my cohort" and "I hid it this term".
2. **A delta table keyed by term** (this spec). The cohort default keeps being recomputed; the table records only deviations, and the term is in the key so a deviation never leaks across terms.

What goes wrong without the term in the key: a hide recorded in the fall keeps hiding the subject in the spring, and a summer add reappears the next academic year. Both are silent and both look like catalog bugs.

## 2. Architecture & design

One table, `public.student_subject_overrides`, plus its policies and grants. No function, no view, no RPC, and nothing with `SECURITY DEFINER` on the path.

| column | type | meaning |
| --- | --- | --- |
| `id` | `uuid` primary key, `default gen_random_uuid()` | row identity, so a single deviation can be removed by id |
| `user_id` | `uuid not null` | the student; `references auth.users (id) on delete cascade` |
| `subject_id` | `uuid not null` | the catalog subject; `references public.subjects (id) on delete cascade` |
| `academic_year` | `integer not null` | start year of the academic year (`2026` = 2026/2027), checked 2000-2100 |
| `semester` | `integer not null` | term inside the year, checked 1-3 to match `profiles.semester` |
| `action` | `text not null` | `add` or `hide`, checked |
| `tag` | `text null` | why an added subject is outside the cohort: `summer`, `elective`, `retake`; checked, and only meaningful for an add |
| `created_at`, `updated_at` | `timestamptz not null default now()` | `updated_at` maintained by the existing `public.set_updated_at()` trigger |

**Key.** `unique (user_id, subject_id, academic_year, semester)`, with the surrogate `id` as the primary key. The term is part of the uniqueness rule, so exactly one deviation exists per student, subject and term, and the second insert is rejected rather than applied twice. Changing direction (add to hide) is an `UPDATE` of that row, not a second row.

**Indexes.** `(user_id, academic_year, semester)` for the "my deviations this term" read and `(subject_id)` for the cascade when a subject is deleted.

**Constraints beyond the issue's table.** `tag is null or action = 'add'` keeps the column honest: a hide has no reason to carry one. The client nulls `tag` on a hide, and the constraint means a future caller cannot smuggle one in.

**Access rules.**

- RLS enabled **and forced**. Forced matters because the table owner (the migration role) would otherwise bypass its own policies.
- One policy per operation, all four scoped to `user_id = auth.uid()`: select, insert (`with check`), update (`using` and `with check`), delete.
- No policy for `anon`, and no privilege for `anon` either. The migration revokes `all` from `PUBLIC` and from `anon` by name, then grants `select, insert, update, delete` to `authenticated`.
- `service_role` is deliberately **not** granted. The baseline grants that role object by object and has no `ALTER DEFAULT PRIVILEGES`, so a table created later inherits nothing for it; the two service-role consumers on `main` (`api/admin/metrics`, `api/health/db`) touch neither subjects nor this table, and the subjects surfaces read as `authenticated` through the browser client. Granting it would be surplus privilege of exactly the kind #532 and #506 exist to remove.
- The revoke names both `PUBLIC` and `anon` for legibility and future-proofing, not because a new table inherits either: the baseline's anon privileges are explicit per-object grants. The revoke states the intended posture in the migration itself, so a later change cannot quietly widen it.
- No `SECURITY DEFINER` anywhere on this path. There is no function to escalate through.

**Out of scope.** The effective-list read that combines the cohort catalog with these deviations is #529; the subjects-page UI that writes them is #530. This spec stops at the table, its policies, its grants and its verification.

## 3. Behavior preservation & regression strategy

Nothing existing changes shape. The table is new, no existing table or column is altered, no policy on an existing table is touched, and no function is added or replaced. The two existing behaviors that must not regress:

1. **The cohort default.** No read path changes in this spec, so a student who has no overrides sees exactly what they see today.
2. **The RLS sweep and the anon posture.** Section 1 of `supabase/tests/rls-verify.sql` discovers tables from `pg_catalog`, so the new table is automatically required to have RLS enabled; the explicit `force` and the anon-privilege assertion are added on top.

## 4. Test specification

All assertions extend `supabase/tests/rls-verify.sql` as Section 4, inside a transaction that always rolls back.

- **4a — posture.** The table has RLS enabled and forced, one policy per operation, no `SELECT` for `anon`, and `INSERT` for `authenticated`.
- **4b — the term key.** A second row for the same student, subject and term is rejected by the unique constraint, proven by an attempted insert rather than by inspecting the index.
- **4c — signed-in scope.** Student A reads and writes their own rows only; an insert naming student B is refused by the policy; a second seeded account sees none of A's rows.
- **4d — anonymous reads nothing.** As `anon`, the read is refused at the grant level or returns zero rows. The blocks seed their own rows first, so the negative half cannot pass on an empty table.

The harness also gained a Section 3.0 anonymous baseline and a 3.13 sweep for anon-executable `SECURITY DEFINER` functions in the same change, which is why the new table's block is numbered 4 rather than 3.13.

## 5. Atomic execution plan

1. `docs(spec): 077 term-scoped subject overrides` — this spec and its tasks file.
2. `feat(db): term-scoped subject overrides table (#528)` — the migration: table, key, checks, indexes, forced RLS, four own-row policies, explicit revokes and the `authenticated` grant.
3. `test(db): cover student_subject_overrides in the RLS harness` — Section 4.
4. `docs(spec-ledger): record 077` — the ledger row.

The migration is applied to a disposable database rebuilt from the full chain, never to production; production application is a separate owner step.
