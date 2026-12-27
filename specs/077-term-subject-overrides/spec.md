# Spec 077 — Term-scoped subject overrides

**Type:** spec first, then a database migration. No app code, no i18n, no UI in this spec.
**Branch:** `feat/528-term-subject-overrides` carries the spec, the migration and the db-verify extension.
**Refs:** issue #528 · spec [074-student-progress-numbers](../074-student-progress-numbers/spec.md) (the term catalog it reads against) · issue #532 (the anon EXECUTE posture the revokes follow) · `docs/agents/references/10-spec-first.md` (anatomy) · `docs/spec-ledger.md`
**Numbering:** derived from disk on `main` (`0e77262`): `specs/` ends at `076-agent-guidance`, so this spec takes **077**; `scripts/check-spec-prefixes.mjs` stays green. Note that `076` mentions `077` in prose as the eventual home of a grading-engine spec; that spec was never drafted and numbering is disk-derived, so this one takes 077 and the grading spec takes the next free number when it is written.

---

## 1. Context & problem statement

A student's subjects come from their cohort: the catalog filtered by the college, department, level and semester recorded on their profile. That is the right default and the wrong rule. Real students take a summer course, retake one subject, or need a subject hidden because it does not apply to them this term, and there is nowhere to record any of that today.

Two designs were considered.

1. **Materialize each student's subject list** when their cohort changes. Rejected: it copies the catalog into per-user rows, drifts the moment the catalog or the cohort changes, and destroys the difference between "not in my cohort" and "I hid it this term".
2. **A delta table keyed by term** (this spec). The cohort default keeps being recomputed; the table records only deviations, and the term is in the key so a deviation never leaks across terms.

What goes wrong without the term in the key: a hide recorded in the fall keeps hiding the subject in the spring, and a summer add reappears the next academic year. Both are silent and both look like catalog bugs.

## 2. Architecture & design

One table, `public.subject_overrides`, plus RLS and grants. No function, no view, no RPC, and nothing with `SECURITY DEFINER` on the path.

| column | type | meaning |
| --- | --- | --- |
| `user_id` | `uuid not null` | the student; `references auth.users (id) on delete cascade` |
| `subject_id` | `uuid not null` | the catalog subject; `references public.subjects (id) on delete cascade` |
| `academic_year` | `integer not null` | start year of the academic year (`2026` = 2026/2027), checked 2000-2100 |
| `semester` | `smallint not null` | term inside the year, checked 1-3 to match `profiles.semester` |
| `action` | `text not null` | `add` or `hide`, checked |
| `tag` | `text null` | optional reason: `summer`, `elective`, `retake`, checked |
| `created_at` | `timestamptz not null default now()` | when the deviation was recorded |

**Key.** `primary key (user_id, subject_id, academic_year, semester)`. The term is part of the key, so exactly one deviation exists per student, subject and term. Changing direction (add to hide) is an `UPDATE` of that row, not a second row. The primary key's leading column also serves the "my overrides for this term" read; a separate index on `subject_id` covers the cascade when a subject is deleted.

**Access rules.**

- RLS enabled and forced. Forced matters because the table owner (the migration role) would otherwise bypass its own policies.
- One policy per operation, all four scoped to `user_id = auth.uid()`: select, insert (`with check`), update (`using` and `with check`), delete.
- No policy for `anon`, and no privilege for `anon` either. The migration revokes `all` from `PUBLIC` and from `anon` by name, then grants `select, insert, update, delete` to `authenticated` and `all` to `service_role`. Naming both is the point: Postgres reaches a role through `PUBLIC`, and Supabase's default privileges grant table access to `anon` and `authenticated`, so a revoke that names only one of the two leaves the other path open. Issue #532 is the same lesson one layer down, on function EXECUTE.

**Out of scope.** The effective-list read that combines the cohort catalog with these deviations is #529; the subjects-page UI that writes them is #530. This spec stops at the table, its policies, its grants and its verification.

## 3. Behavior preservation & regression strategy

Nothing existing changes shape. The table is new, no existing table or column is altered, no policy on an existing table is touched, and no function is added or replaced. The two existing behaviors that must not regress:

1. **The cohort default.** No read path changes in this spec, so a student who has no overrides sees exactly what they see today.
2. **The RLS sweep and the anon posture.** Section 1 of `supabase/tests/rls-verify.sql` discovers tables from `pg_catalog`, so the new table is automatically required to have RLS enabled; the explicit `force` and the anon-privilege assertion are added on top.

## 4. Test specification

All assertions extend `supabase/tests/rls-verify.sql` and run inside a transaction that always rolls back.

- **3.13a — posture.** Two seed rows exist (control count = 2, so the later anon assertion cannot pass on an empty table), and `has_table_privilege('anon', …)` is false for select, insert, update and delete.
- **3.13b — anonymous reads nothing.** As `anon`, the read is refused at the grant level or returns zero rows, with the two-row control from 3.13a proving the table is not empty.
- **3.13c — signed-in scope and constraints.** As student A: one own row visible, zero rows belonging to student B; an insert for student B is refused by the policy; a second row for the same user, subject and term is refused by the primary key; `action = 'remove'` is refused by the check; and updating the own row from `add` to `hide` succeeds, which is the supported way to change direction.

The unique constraint is proven by the attempted second insert, not by inspecting the index. The cross-user assertions are two-sided: they prove the row exists for its owner and is invisible to the other student.

## 5. Atomic execution plan

1. `docs(spec): 077 term-scoped subject overrides` — this spec and its tasks file.
2. `feat(db): add term-scoped subject_overrides table` — the migration: table, key, checks, index, forced RLS, four own-row policies, explicit revokes and grants.
3. `test(db): cover subject_overrides in the RLS harness` — section 3.13 of `supabase/tests/rls-verify.sql`.
4. `docs(spec-ledger): record 077` — the ledger row.

Each commit passes the repository's pre-commit gates (markdownlint for the docs commits; `db-verify` for the migration and harness commits). The migration is applied to a disposable database rebuilt from the full chain, never to production; production application is a separate owner step.
