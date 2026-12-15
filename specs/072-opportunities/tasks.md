# Spec 072 — tasks

Checklist for the implementation card that follows this spec (branch name not fixed yet; do not reuse `spec/072-opportunities`, which carries the spec itself).

Every commit runs `pnpm -r typecheck && pnpm lint && pnpm test` before the next one.

## 0. Before code (owner gate)

Nothing here starts until §7 of the spec is answered. The spec is approved or amended first, per I11.

- [ ] Owner answers open decision 1: tab name in `ar` and `en`.
- [ ] Owner answers open decision 2: do third-party training offers compete with `/courses`, and how must they differ.
- [ ] Owner answers open decision 3: public to guests, or signed in only.
- [ ] Owner answers open decision 4: the six-entry cap.
- [ ] Owner answers open decision 5: web plus desktop for the first campaigns, mobile later.
- [ ] Owner decides whether the department filter needs an RLS predicate (spec §6, "The department filter is a query, not a policy") or the query-level filter is acceptable for v1.

## 1. Database

- [ ] `supabase/migrations/20261212000000_sponsor_placements.sql`: table, `kind`/`href`/`summary`/window checks, `department_id` and `course_id` FKs with `on delete set null`, `priority` default 0, `is_active` default true, `created_by`, timestamps, `update_updated_at_column()` trigger
- [ ] RLS enabled, public live-rows read policy, admin all policy
- [ ] Index on `(is_active, starts_at desc)`
- [ ] `pnpm types:generate` in the same commit, so `packages/shared/src/types/database.generated.ts` matches the migration
- [ ] `supabase/tests/rls-verify.sql` Section 3 case: anon sees live rows only; expired and future rows invisible; admin writes; non-admin cannot

## 2. Shared contract

- [ ] `SponsorPlacementSchema` beside `NewsSchema` in `packages/shared/src/types/schemas/index.ts` (`kind` enum, `href` https-only, `summary` <= 240, `ends_at > starts_at`)
- [ ] Unit tests for the schema, including the four rejection cases
- [ ] `pnpm --filter @masarx/shared test` green

## 3. Route and components

- [ ] `apps/web/src/app/[locale]/opportunities/page.tsx`: RSC, `createClient()`, live-placement query with the department narrowing, seeds the client
- [ ] `apps/web/src/app/[locale]/opportunities/loading.tsx`: skeleton grid
- [ ] `_components/OpportunitiesClient.tsx`: kind filter (all / sponsors / training), list, honest empty state
- [ ] `_components/PlacementCard.tsx`: image if set, title, one line of copy, "Sponsored" label on sponsor entries only, outbound link with `target="_blank"` and `rel="noopener noreferrer"`
- [ ] `apps/web/src/hooks/useOpportunities.ts`: `useQuery(["opportunities"], staleTime 5 min, initialData)` following the `useNews` seeding pattern
- [ ] Client unit tests: empty state, both kinds, filter, label only on sponsors, guest sees whole-tenant rows only
- [ ] Route stays public: `rg -n "opportunities" apps/web/src/lib/supabase/proxy.ts` returns nothing

## 4. Nav and i18n (one commit)

- [ ] `AppNav.tsx`: `opportunities` item directly after `news` in `primaryNavItems`
- [ ] `navIcons.ts`: `opportunities: Briefcase`
- [ ] `packages/shared/src/messages/{ar,en}/opportunities.json`: new namespace
- [ ] `packages/shared/src/messages/{ar,en}/nav.json`: one key, in the wording the owner picked
- [ ] `packages/shared/src/messages/types.ts`: `MESSAGE_NAMESPACES` entry
- [ ] `packages/shared/src/i18n/index.ts`: both imports and both map entries
- [ ] `apps/web/src/i18n/request.ts`: both loaders
- [ ] `namespaces-parity.test.ts` green

## 5. Tests and evidence

- [ ] `apps/web/e2e/opportunities.spec.ts`: both locales, `**/rest/v1/**` mocked, nav item, empty state, cards, filter
- [ ] `components/sidenav/__tests__/AppNav.test.tsx`: new item asserted
- [ ] `components/__tests__/footerRoutes.test.ts` and `e2e/sidenav.spec.ts`: updated only if a footer link is added
- [ ] `pnpm --filter web test:e2e -- opportunities sidenav` green
- [ ] I17 before and after Playwright screenshots in `docs/media/` for both locales and both widths (<= 500 KB each)
- [ ] Desktop rebuilt and reinstalled, or owner notified

## 6. Docs

- [ ] `docs/FEATURES.md`: the opportunities area described next to News
- [ ] `docs/sponsors/media-kit.md` line 50 and `media-kit.ar.md`: point at spec 072 instead of calling the area unspecified
- [ ] `CHANGELOG.md` entry

## 7. After merge

- [ ] `docs/spec-ledger.md` row for 072 (squash SHA and PR number) in a docs-only PR, per the house rule
- [ ] First campaign rows inserted by hand with `created_by` set, using the insert statement recorded in the implementation PR
