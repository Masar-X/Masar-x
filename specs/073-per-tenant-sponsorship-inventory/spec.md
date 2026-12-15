# Spec 073 — Per-tenant sponsorship inventory (#451)

## 1. Context & problem statement

#451 asks to sell sponsor placements inside a single tenant's audience instead of
the whole platform: a bootcamp in the CS tenant, a medical course in the medicine
tenant. The commercial terms are agreed outside the repo, and self-serve
advertiser signup is explicitly out of scope.

Two things already exist, and this spec depends on both.

1. **There is no sponsor code in the tree.** At `main` 7e22a0c there is no
   `sponsor_placements` migration and no `/opportunities` route; the only
   sponsorship-related artefacts are the issues.
2. **Spec 072 already designs the surface and the table.** PR #486 merged
   `specs/072-opportunities/spec.md`: one `sponsor_placements` table in each
   tenant's own database, a public `/opportunities` tab next to News, department
   targeting through one nullable `department_id`, a live-window read predicate,
   a hard limit of 6 rows, and a deliberate exclusion of price, contract and
   click counters (§2.3, §2.6). Its implementation has not landed yet.

So #451's open question is not where a placement lives. It is **what the
inventory is**: how many placements a tenant has to sell, who may fill one, what
" sold" means when the page can only render N rows, and whether that state is
recorded anywhere or merely implied by whichever rows happen to be live.

This spec answers that, as a layer over 072 rather than a second design. It is
spec-first per I11 because it adds a table with an admin-only permission
boundary and because its phase 1 is conditional on an owner decision.

### 1.1 What "one tenant and one audience type" means here

`tenants/*/tenant.config.json` (`slug`, `supabase`, `vercel`, `brand`,
`displayName`, `officialUniversity`) is the registry, and each tenant is a
separate Supabase project plus a separate deployment. There is no `tenant_id`
column anywhere in the baseline, and 072 §2.3 deliberately keeps it that way: the
deployment decides the tenant.

The audience *type* inside a tenant is a row in `public.departments`
(`baseline.sql:678`: `id`, `name`, `is_active`, `sort_order`), which is the same
key `profiles.department_id` points at (`baseline.sql:446`, FK at `:910`). A
tenant with one programme has no departments and its inventory is the whole
tenant (`department_id is null`).

Read #451's "CS tenant / medicine tenant" through that model: a different faculty
is a different tenant, and a different programme inside one faculty is a
department. Both axes exist, and only one of them needs a column.

## 2. Architecture & design

### 2.0 What 072 already decides, not re-decided here

- One table per tenant database, `sponsor_placements`, with the column set in
  072 §2.6.
- Public read policy: `is_active and now() >= starts_at and now() < ends_at`.
- Department targeting by `department_id`, null meaning the whole tenant.
- Ordering `priority desc, starts_at desc, id`, limit 6.
- No price, sponsor contact, invoice, contract reference, impression or click
  counter. Commercial terms stay out of a public repo.
- Rows are seeded by hand in phase 1; admin UI is out of scope.

Everything below builds on that table. No parallel placements table.

### 2.1 The inventory unit

One **slot** is `(audience segment, period, capacity)` inside one tenant's
database:

- **audience segment** — a `departments.id`, or null for the whole tenant.
- **period** — `period_start` / `period_end`, the window the sponsor bought.
- **capacity** — how many placements the slot may render. One by default.

A placement is *sold* when it is bound to a slot inside its window. A slot is
*open* when it is not bound and its period has not ended. That is the whole
vocabulary: open, held, sold, closed. No auctions, no rotation, no bidding.

### 2.2 Two ways to have inventory (owner gate D1)

**(a) Derived capacity — no schema.** The number of sellable placements is the
limit already in 072 §2.3 (6), and "sold" is simply the count of live rows for a
department. Nothing new is stored.

- Cost: zero. Correct for "we have six slots per tenant and we fill them by hand".
- Cannot express: a slot promised to a sponsor before their creative exists, how
  many slots remain for a period, or the difference between "we sold three" and
  "three rows happen to be live this week".

**(b) Explicit inventory — one table.** `public.sponsor_slots`, in each tenant's
database, added by a timestamped migration after 072's.

| column | type | note |
| --- | --- | --- |
| `id` | uuid pk | `gen_random_uuid()` |
| `department_id` | uuid | nullable, references `departments`, `on delete set null`; null = whole tenant |
| `period_start`, `period_end` | timestamptz | not null, check `period_end > period_start` |
| `capacity` | integer | not null default 1, check between 1 and 6 |
| `status` | text | not null default `open`, check in (`open`, `held`, `sold`, `closed`) |
| `placement_id` | uuid | nullable, references `sponsor_placements(id)` `on delete set null`, **unique** when set |
| `created_by` | uuid | provenance, required in practice |
| `created_at`, `updated_at` | timestamptz | `update_updated_at_column()` trigger |

RLS on, admin only, and no public read at all:

```sql
create policy sponsor_slots_manage_admin on public.sponsor_slots
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
```

No public SELECT policy is deliberate. 072 accepted that sponsor *titles* are
public because the page renders them; an inventory ledger is different — a
public read would tell any visitor which slots are unsold and what the tenant
charges attention for. With RLS on and only an admin policy, anon sees nothing.

One index on `(status, period_start)`.

*Recommended:* (a) unless the owner intends to promise a number of placements
before creative exists, in which case (b). Under (a) this spec adds no code and
#451 closes as covered by 072 with a note; under (b) the rest of this spec
applies.

### 2.3 Binding a placement to a slot

Under D1(b), the binding is validated by a trigger, not by the application,
because two writers exist from day one (the owner's SQL and any later admin UI):

```sql
create or replace function public.sponsor_slots_guard()
returns trigger language plpgsql as $$
declare p public.sponsor_placements;
begin
  if new.placement_id is null then
    if new.status = 'sold' then
      raise exception 'A sold slot needs a placement' using errcode = '23514';
    end if;
    return new;
  end if;
  select * into p from public.sponsor_placements where id = new.placement_id;
  if p.id is null then
    raise exception 'Placement % does not exist', new.placement_id using errcode = '23503';
  end if;
  if p.starts_at < new.period_start or p.ends_at > new.period_end then
    raise exception 'Placement window must sit inside the slot period' using errcode = '23514';
  end if;
  if new.department_id is not null and p.department_id is distinct from new.department_id then
    raise exception 'Placement audience must match the slot audience' using errcode = '23514';
  end if;
  new.status := 'sold';
  return new;
end $$;

create trigger sponsor_slots_guard
  before insert or update of placement_id, status on public.sponsor_slots
  for each row execute function public.sponsor_slots_guard();
```

The unique constraint on `placement_id` is what stops one placement being sold
into two slots; the window and audience checks stop a slot being filled with a
campaign it was not sold for.

### 2.4 What the page does differently

Under D1(a): nothing at all. Under D1(b), one line: the limit becomes the summed
capacity of slots that are `open` or `sold` for the current window, falling back
to the constant 6 when no slot rows exist for that tenant. The placement query,
ordering and RLS are untouched, so 072's CLS and empty-state work stands.

A slot that is sold but has no live placement yet is an internal state. The page
keeps 072's honest empty state rather than showing "sold out": a student does not
need to know inventory exists.

### 2.5 The operator's view

Phase 1 has no UI. The owner fills slots and placements by SQL, the way 072 §2.8
seeds the first campaign. The implementation PR carries the exact statements,
including a read that lists open and sold slots per department for the current
window. A screen for this is its own card, not part of 073.

### 2.6 No cross-tenant view, by construction

Each tenant is its own database, so "which tenants have sold slots" cannot be one
query, and nothing here proposes a shared inventory service. The tenant registry
stays `tenants/*/tenant.config.json`; the commercial picture lives with the owner.
Saying this in the spec is cheaper than someone building a cross-tenant table that
would have to hold every tenant's sponsor names in one place.

## 3. Behaviour preservation & regression strategy

- Under D1(a) there is no code change: 072's implementation is the deliverable and
  this spec is a written answer to #451.
- Under D1(b) the only behavioural change is the row limit on `/opportunities`.
  Ordering, targeting, RLS and the empty state stay as 072 defines them.
- `sponsor_slots` has no public read policy, so the anon surface and the sitemap
  do not change.
- Existing tables are untouched; the trigger reads `sponsor_placements` and never
  writes it.
- A migration that adds a table with an admin-only policy cannot affect the study,
  quiz or assistant surfaces.

## 4. Test specification

- Migration: re-running is a no-op; `capacity` outside 1..6 is rejected;
  `period_end <= period_start` is rejected; the status check rejects an unknown
  value.
- RLS: anon `select` on `sponsor_slots` returns no rows; an authenticated
  non-admin insert fails; an admin insert succeeds.
- Trigger: binding a placement whose window is outside the slot period fails;
  binding a placement from another department fails; binding the same placement
  to a second slot fails on the unique constraint; setting `status='sold'` with
  no placement fails; a valid binding flips `status` to `sold`.
- Query: with no slots the page limit is 6; with two open and one sold slot the
  limit is 3; slots in another window are ignored.
- Component: the empty state renders unchanged when a slot is sold but no
  placement is live.

## 5. Atomic execution plan

**Dependency.** Implementation starts only after 072's implementation merges:
`sponsor_placements` does not exist on `main` at 7e22a0c, so these commits have
nothing to reference before then. Under D1(a) there is no phase 1 at all.

Each commit runs the full gate list in `docs/agents/references/08-precommit.md`
before the next starts.

1. `feat(db): sponsor_slots inventory table with admin-only RLS` — §2.2 (b), its
   migration and the RLS tests, `pnpm types:generate` in the same commit.
2. `feat(db): bind placements to slots with window and audience guards` — §2.3
   trigger plus its tests.
3. `feat(web): derive the opportunities limit from live slots` — §2.4, one query
   change and the component test for the empty state.
4. `docs: spec-ledger row for 073`.

## 6. Risks

- **Two tables for one concept.** If 072 later grows its own inventory, there are
  two answers. Mitigated by building on `sponsor_placements` rather than a
  parallel placement table, and by D1 being answered before any code.
- **Commercial data in a public repo.** Sponsor names already become public in
  072's `title`. The slot table adds no terms and is admin-read-only, but a seed
  file with a real sponsor name is still public — the same exposure 072 accepted,
  worth saying once more because this table is where a contract reference would
  be tempting.
- **A sold slot whose creative never arrives.** The window containment rule keeps
  the placement honest; the page shows the empty state, and the slot stays sold
  until the owner closes it. No automatic expiry.
- **Wrong-project rows.** Because there is no `tenant_id`, a slot inserted into
  the wrong tenant's database is invisible rather than wrong. That is the safer
  failure, and it is why the tenant registry stays the only cross-tenant truth.

## 7. Open owner decisions

**D1 — Explicit inventory or derived capacity?** *Recommended: (a).*
- (a) Derived: capacity is 072's limit of 6; nothing new is stored. #451 closes as
  covered by 072.
- (b) Explicit: `sponsor_slots` as in §2.2, for a tenant that sells against a
  stated number of placements.
- *Consequences:* (a) cannot report remaining inventory and cannot record a slot
  before creative exists. (b) adds a table, a trigger, an admin-only policy and a
  by-hand seeding step, and its implementation waits for 072's.

**D2 — Who fills a slot?** *Recommended: the owner by SQL in phase 1.*
- (a) owner by SQL, as 072 seeds placements; (b) an admin UI now.
- *Consequences:* (a) keeps the surface small and is what the first campaign
  needs; (b) is a screen, a form, a permission and its own card.

**D3 — One sponsor per slot, or several?** *Recommended: one.*
- (a) `capacity` default 1, one placement per slot; (b) a slot may carry several.
- *Consequences:* (a) makes "sold" unambiguous and the unique constraint simple.
  (b) needs per-slot counting and a different binding rule.

**D4 — Inventory per department in v1?** *Recommended: yes, with null = whole
tenant.*
- (a) department-level slots as in §2.1; (b) tenant-level only.
- *Consequences:* (a) matches 072's targeting and lets a bootcamp buy the CS
  audience inside a multi-programme faculty. (b) is simpler and cannot express
  #451's own example inside a faculty that has programmes.

## 8. What this spec could not verify

- **072's applied schema.** 072 is merged as a spec; its migration
  (`supabase/migrations/20261212000000_sponsor_placements.sql`) and its
  `/opportunities` route are not on `main` at 7e22a0c. Every column name here is
  072's design, not a table I could read.
- **Production department rows.** `departments` is seeded per tenant
  (`baseline.sql:678`); the repo cannot show whether a given tenant has one
  department or several, which is exactly what decides D4's value.
- **Commercial reality.** Prices, contract terms and whether any sponsor has been
  approached are outside the repo by #451's own scope.
- **Whether a cross-tenant sales view is wanted.** Nothing in the repo says; §2.6
  assumes not.
