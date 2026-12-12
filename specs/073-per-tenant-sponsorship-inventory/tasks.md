# Spec 073 — tasks

Checklist for the implementation card that follows this spec. Branch name is not fixed; do not reuse `docs/073-per-tenant-sponsorship-inventory`, which carries the spec.

Every commit runs `pnpm -r typecheck && pnpm lint && pnpm test` before the next one, per `docs/agents/references/08-precommit.md`.

**This card is conditional.** Under D1(a) — derived capacity — there is nothing to build: 072's limit of 6 is the inventory and this card closes with a note pointing at 072. Everything below §1 assumes D1(b), the explicit `sponsor_slots` table.

## 0. Before code (owner gates)

Nothing starts until these are answered. The spec is approved or amended first, per I11.

- [ ] **D1** — derived capacity (no code, close this card) or explicit `sponsor_slots` table (the rest of this file).
- [ ] **D2** — who fills a slot: the owner by SQL, or an admin UI now. If a UI, it is its own card and this one stops at the table.
- [ ] **D3** — one sponsor per slot, or a slot may carry several. A "several" answer changes the unique constraint in §1.
- [ ] **D4** — inventory per department in v1, or tenant-level only. "Tenant-level only" drops `department_id` from the table and the audience check from the trigger.
- [ ] **D5** — does the derived limit ship behind a feature flag? See §4.

## 1. Database (D1(b) only)

- [ ] **Dependency first:** 072's `sponsor_placements` migration is merged and applied. It does not exist on main at 7e22a0c, so this section cannot start before then.
- [ ] `supabase/migrations/<next-timestamp>_sponsor_slots.sql`: `id`, `department_id` (nullable FK `on delete set null`), `period_start`/`period_end` with `period_end > period_start`, `capacity` check 1..6, `status` check in (`open`,`held`,`sold`,`closed`), `placement_id` (nullable FK, unique), `created_by`, timestamps with `update_updated_at_column()`
- [ ] RLS enabled; one admin policy (`public.is_admin()`) and **no public SELECT policy** — assert anon sees nothing
- [ ] Index on `(status, period_start)`
- [ ] `sponsor_slots_guard` trigger per spec §2.3: window containment, audience match, unique placement, `sold` requires a placement, valid binding flips status
- [ ] `pnpm types:generate` in the same commit so `packages/shared/src/types/database.generated.ts` matches
- [ ] `supabase/tests/rls-verify.sql` Section 3 cases: anon select returns nothing; non-admin insert fails; admin insert succeeds

## 2. Read path

- [ ] Under D1(a): nothing. Confirm 072's `/opportunities` limit is the constant 6 and record that in the card.
- [ ] Under D1(b): the page's limit becomes the summed capacity of `open` + `sold` slots for the current window, falling back to 6 when no slot rows exist. One helper, one call site, no change to the placement query, ordering or RLS.
- [ ] Unit test on the helper: no slots -> 6; two open and one sold -> 3; slots outside the window ignored.

## 3. Route and components

- [ ] No new route and no new component in this card. `/opportunities`, `PlacementCard` and `OpportunitiesClient` belong to 072 and are not duplicated here.
- [ ] Verify 072's page renders unchanged with slots present: the empty state, the "Sponsored" label and the outbound-link attributes stay as 072 specifies.
- [ ] If D5 says the limit ships behind a flag, the flag lives at the single call site from §2, not inside a component.

## 4. Feature flag (D5)

- [ ] Decide whether the derived limit is flagged at all. Recommended: **no flag** — the value is a row count, the fallback is the current constant, and a flag adds a second source of truth for inventory.
- [ ] If the owner wants one, use the existing pattern rather than inventing one: a `NEXT_PUBLIC_` variable read at the call site, documented in `.env.example`, with the default preserving today's behaviour.
- [ ] If a flag is added, one test asserting both states.

## 5. Tests and evidence

- [ ] Migration: re-running is a no-op; each check constraint rejects its bad value.
- [ ] Trigger: five rejection cases and one acceptance from spec §4.
- [ ] Component: `/opportunities` empty state unchanged when a slot is sold but no placement is live.
- [ ] Playwright: only if §2 changed rendered output; both locales, `**/rest/v1/**` mocked.
- [ ] I17 evidence is linked in the PR as permanent HTTPS URLs and never committed under `docs/media/`, per `docs/agents/references/14-docs-media.md` and `docs/media/README.md`.

## 6. Docs

- [ ] `docs/FEATURES.md`: one line on inventory if D1(b) ships.
- [ ] The operator SQL from spec §2.5 recorded in the PR description, not in the repo.
- [ ] `CHANGELOG.md` entry.

## 7. After merge

- [ ] `docs/spec-ledger.md` row for 073 (squash SHA and PR number) in a docs-only PR, per the house rule.
- [ ] First slots inserted by hand with `created_by` set, using the statement recorded in the implementation PR.
