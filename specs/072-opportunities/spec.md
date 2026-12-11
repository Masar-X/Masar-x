# Spec 072 — Opportunities: sponsor and training content in its own area

**Type:** spec only (docs, I11 spec-first). No code, no migration, no route in this PR.
**Branch:** `spec/072-opportunities`, cut from `origin/main` `f848086`
**Refs:** #453 (parent issue) · #451 (per-tenant inventory model) · #452 (commercial terms stay out of the repo) · spec 055 (faculty brand strings) · spec 070 (last spec on disk)
**Numbering:** derived from disk, per `docs/agents/references/10-spec-first.md`. `specs/` ends at `070-remove-materials-page` on current `main`, so `max + 1` is `071`. `071` is already claimed by open PR #483 (`docs/071-official-vs-community-material-spec`), and `docs/spec-ledger.md` forbids reusing a number, so this spec takes **072**. `scripts/check-spec-prefixes.mjs` stays green because `072` is unique.

---

## 1. Context & problem statement

Issue #453 asks for sponsor and training content to live in its own area, out of the study flow. The design below is the proposal comment posted on that issue on 2026-12-11 (written against a fresh clone of `origin/main` at `f848086`). This spec carries that design forward, gives it a number, and keeps its five open owner questions open in §7.

### The repo has no sponsor code today

**State this plainly: there is no sponsor, advert, placement or inventory implementation in the repository.** Searching `apps/web/src` and `packages/shared/src` for sponsor, advert, promoted and placement returns nothing. `specs/` ends at `070`. There is no table, migration, Zod schema, component, route, nav item or i18n namespace for any of it. #451 is the only written statement of the inventory model.

The only sponsor material in the repo is `docs/sponsors/media-kit.md` and its Arabic twin `docs/sponsors/media-kit.ar.md`. Line 44 describes the placement as appearing in "the opportunities and training area of the deployment", and line 50 says that area is "specified and not built yet". That second claim is wrong today: the area is not specified either. **This spec is the first written form of the design**, so line 50 can only point at something once this lands.

The closest thing to a promotional surface in the app is not sponsor content. `apps/web/src/components/BottomBannerStack.tsx` renders the PWA install and notification prompts, and `apps/web/src/app/[locale]/_components/DesktopAppBanner.tsx` promotes the desktop app. Neither is a content slot, and neither is reused as one.

### What the navigation and tenancy look like today

- Navigation is one fixed array, `primaryNavItems` in `apps/web/src/components/sidenav/AppNav.tsx` (lines 333-384): home, news, subjects, schedules, courses, quizzes, assistant, downloads. Downloads is filtered out of the desktop rail at line 386. Icons come from `NAV_ICONS` in `apps/web/src/components/sidenav/navIcons.ts`. Labels come from `packages/shared/src/messages/{ar,en}/nav.json`. The footer keeps a separate list in `apps/web/src/components/footer/FooterLinks.tsx`.
- Tenant scoping is deployment scoping. `supabase/migrations/20261031000000_baseline.sql` has no `tenant` column anywhere, and each faculty is its own Supabase project and Vercel project (`tenants/<slug>/tenant.config.json`, `tenants/README.md`). A row written in one tenant's database is invisible to every other tenant by construction, so there is nothing for a `tenant_id` column to filter.

### Why a spec is required

Three of the repo's own triggers apply (`docs/agents/references/10-spec-first.md`): a new route with its own components, a database schema change, and a feature spanning more than one component. `docs/spec-ledger.md` also requires non-trivial work to be planned spec-first with the number taken from disk.

### Scope of the first version

One public route, one table, one nav item, one i18n namespace. No admin UI, no scheduling logic, no tracking, and no change to any study page. Everything in §2 is scoped to that.

---

## 2. Architecture & design

### 2.1 A tab of its own, next to News

The new area is a main navigation item ("Opportunities") pointing at `/opportunities`, placed directly after `news` in `primaryNavItems`. Both are broadcast surfaces that are not part of coursework, and News is the existing example of a tab that lives outside the study loop.

**Why not a section inside `/courses`.** `/courses` is the paid, instructor-led catalog (`courses`, `enrollments`, `reviews`), readable only by authenticated users (`Authenticated users can view published courses`, baseline line 4054). A placement inside it would inherit that access rule, would read as "a course you can enroll in", and would sit inside a purchase decision. `/trw` and `/non-academic` are the gated "The Road Within" training system behind `TRWAccessGate`, and the new area is not another name for either. Training offers can appear in the new tab and link to a TRW course, but the tab itself stays outside every gated or transactional flow.

### 2.2 What the page shows

One list of live placements for this deployment, with a small filter for all, sponsors, or training. Each entry is an image if one is set, a title, one line of copy, and a link out. Sponsor entries carry a visible "Sponsored" label, and every outbound link opens in a new tab with `rel="noopener noreferrer"`. Before the first campaign the page shows an honest empty state, not a placeholder that looks like an offer. Loading uses a skeleton.

The page is server-rendered with the list seeded into the client query, the way the news page had to be rebuilt after client-only mounting measured CLS 0.490 (`apps/web/src/app/[locale]/news/page.tsx` header comment, spec 034 Track A). `useNews` already shows the seeding pattern to copy: an `initialData` option on the hook, set only for the public view.

### 2.3 How a placement is selected per tenant

1. **The deployment decides the tenant.** `NEXT_PUBLIC_FACULTY` plus that tenant's own Supabase project means no tenant filter in code and no `tenant_id` column, matching a baseline that has no tenant columns anywhere.
2. **Inside the tenant the query is live rows only:** `is_active = true and starts_at <= now() < ends_at`, ordered by `priority desc, starts_at desc, id`, limited to 6. The limit is the inventory size and it lives in one place, so the number sold matches what the page can show.
3. **Department targeting is one nullable column.** `department_id is null` means the whole tenant. When it is set, the row is shown only to viewers whose `profiles.department_id` matches (`departments` at baseline line 678, `profiles.department_id` at line 446). Guests have no profile, so they see whole-tenant placements only.
4. **No rotation, no auction, no per-viewer shuffle in v1.** Overlapping rows at the same priority break the tie by `starts_at` and then `id`, so the same visitor sees the same order on every render.

`starts_at` and `ends_at` are a **declarative window inside the read predicate**, not scheduling logic. There is no job, no queue, no rotation and no cron: a row that has passed `ends_at` simply stops being returned, and a row whose `starts_at` is in the future is invisible until then. This is the whole of the timing behavior in v1.

Note that this differs from `news`, which has `is_active` but no window (`CREATE POLICY "Anyone can view active news" ... USING (is_active = true)`), and from `news.department`, which is free text rather than a key. Placements target a department by id, because that is the only value `profiles.department_id` can be matched against.

### 2.4 What this explicitly does not change

Home, subjects, summaries, schedules, quizzes, quiz-play, quiz-attempts and the assistant render exactly as they do now, with no placement slot on any of them and no change to any quiz, exam or attempt table. The ZANE system prompt and the faculty brand strings are untouched (spec 055). `/courses`, `/trw` and `/non-academic` keep their access rules. No event tracking is added to any page.

### 2.5 Routing and component sketch

```
apps/web/src/app/[locale]/opportunities/
  page.tsx                        RSC: createClient(), live-placement query, pass initialPlacements
  loading.tsx                     skeleton grid
  _components/
    OpportunitiesClient.tsx       kind filter, list, empty state; TanStack seeded from the RSC page
    PlacementCard.tsx             image, title, summary, Sponsored label, outbound link
    __tests__/OpportunitiesClient.test.tsx
apps/web/src/hooks/useOpportunities.ts        useQuery(["opportunities"], staleTime 5 min, initialData)
packages/shared/src/types/schemas/index.ts    SponsorPlacementSchema beside NewsSchema
apps/web/src/components/sidenav/AppNav.tsx    item after news
apps/web/src/components/sidenav/navIcons.ts   opportunities: Briefcase (lucide-react)
packages/shared/src/messages/{ar,en}/opportunities.json   new namespace
packages/shared/src/messages/{ar,en}/nav.json             one key
```

The route stays public. It must not be added to `protectedUserRoutes` in `apps/web/src/lib/supabase/proxy.ts` (currently `['/profile', '/quiz-attempts', '/add-video', '/add-file']`).

### 2.6 Data model

One table, in each tenant's own database, added by a timestamped migration following the latest one on main (`20261208120000_pilot_events.sql`): `supabase/migrations/20261212000000_sponsor_placements.sql`.

| column | type | note |
| --- | --- | --- |
| `id` | uuid pk | `gen_random_uuid()` |
| `kind` | text | check in (`sponsor`, `training`) |
| `title` | text | not null |
| `summary` | text | not null, `length <= 240` |
| `href` | text | not null, `^https://` only |
| `image_url` | text | nullable, Cloudinary URL |
| `department_id` | uuid | nullable, references `departments`, `on delete set null` |
| `course_id` | uuid | nullable, references `courses`, `on delete set null`, for a training offer that points at a TRW course |
| `priority` | integer | not null, default 0, mirrors `news.priority` |
| `starts_at`, `ends_at` | timestamptz | not null, check `ends_at > starts_at` |
| `is_active` | boolean | not null, default true, the kill switch |
| `created_by` | uuid | provenance, required in practice even though the column allows null |
| `created_at`, `updated_at` | timestamptz | `update_updated_at_column()` trigger |

RLS on, policies mirroring news (baseline lines 4116-4117) with the window added:

```sql
CREATE POLICY "Anyone can view live sponsor placements" ON public.sponsor_placements
  FOR SELECT TO public
  USING (is_active AND now() >= starts_at AND now() < ends_at);

CREATE POLICY sponsor_placements_manage_admin ON public.sponsor_placements
  FOR ALL TO authenticated
  USING (is_admin()) WITH CHECK (is_admin());
```

One index on `(is_active, starts_at desc)`.

Deliberately absent: price, sponsor contact, invoice or contract reference, and any click or impression counter. #451 and #452 keep commercial terms out of the repo, and the read policy is public, so any column added later is visible to anonymous visitors.

Types stay end to end (invariant I2): the Zod schema in `packages/shared/src/types/schemas/index.ts`, the `Database` row through `pnpm types:generate`, and the hook reading through that type.

### 2.7 i18n wiring

A new namespace needs five edits that must land together or `packages/shared/src/messages/__tests__/namespaces-parity.test.ts` fails: `packages/shared/src/messages/{ar,en}/opportunities.json`, `MESSAGE_NAMESPACES` in `packages/shared/src/messages/types.ts`, the imports and both maps in `packages/shared/src/i18n/index.ts`, and the two loaders in `apps/web/src/i18n/request.ts`.

### 2.8 Seeding the first campaign

With admin UI out of scope, the first campaign's rows are inserted by hand. The implementation PR carries the exact insert statement and requires `created_by`, so a production row is never anonymous.

---

## 3. Behavior preservation & regression strategy

- No change to any existing route, component, hook or study page. The only shared files touched are additive: a new Zod schema, one new nav entry, one new icon key, one new namespace, two new `nav.json` keys.
- The sidebar keeps its existing order with one item inserted after `news`, and downloads stays filtered from the desktop rail exactly as now.
- No existing table, policy, API contract or auth flow changes. The migration is create-only.
- TypeScript is the safety net: any consumer of a changed schema fails `pnpm typecheck`, and `pnpm types:generate` makes the table's row type real rather than hand-written.
- The i18n parity test pins the namespace wiring, and `scripts/check-spec-prefixes.mjs` pins `072` as unused before this spec.

---

## 4. Test specification

**Unit.** `SponsorPlacementSchema`: rejects a non-`https` href, a summary over 240 characters, an unknown `kind`, and `ends_at` at or before `starts_at`. `OpportunitiesClient`: empty state, both kinds rendered, the kind filter, "Sponsored" present on sponsor entries only, outbound link carries `target="_blank"` and `rel="noopener noreferrer"`, and a guest sees only whole-tenant rows.

**RLS.** A case in `supabase/tests/rls-verify.sql` Section 3: anon sees live rows only, an expired row and a future row are invisible, an admin can write, a non-admin authenticated user cannot.

**E2E.** `apps/web/e2e/opportunities.spec.ts` in both locales with `**/rest/v1/**` mocked: nav item present and active state correct, empty state, cards render, filter switches lists. The nav assertions in `apps/web/src/components/sidenav/__tests__/AppNav.test.tsx`, `apps/web/src/components/__tests__/footerRoutes.test.ts` (only if a footer link is added) and `apps/web/e2e/sidenav.spec.ts` are updated for the new item.

**Gates** (per `docs/agents/references/08-precommit.md`): `pnpm -r typecheck`, web vitest, `pnpm --filter web test:e2e -- opportunities`, lint, i18n parity. I17 applies because this adds a visible nav item and a new page, so the implementation PR needs before and after Playwright screenshots in `docs/media/` for both locales and both widths, plus the desktop rebuild note.

---

## 5. Atomic execution plan

1. `feat(db): sponsor_placements table, RLS and index` (§2.6), with `pnpm types:generate` in the same commit so types never lag the migration.
2. `feat(shared): SponsorPlacementSchema` (§2.6), unit tests included.
3. `feat(web): /opportunities page, client, card and hook` (§2.2, §2.5), with the RSC seed and the client unit tests.
4. `feat(web): opportunities nav item, icon and i18n namespace` (§2.1, §2.7, all five wiring edits in one commit because the parity test is all-or-nothing).
5. `test(db,web): rls-verify case and opportunities e2e` (§4).
6. `docs: opportunities in FEATURES, and point the media kit at spec 072` (§1), plus the I17 screenshots.

Each commit runs the full gate list before the next.

---

## 6. Risks

- **No delivery numbers.** `apps/web/src/lib/analytics.ts` records an owner directive from 2026-10-21 that page views and clicks were removed from Postgres as "Free-Tier bloat and surveillance-style tracking". A placement page cannot count impressions or clicks without contradicting that directive, so a sponsor gets a live placement and no report. If proof of delivery is needed, that is a separate owner decision, and the media kit already refuses to publish estimates.
- **The department filter is a query, not a policy.** RLS returns every live row in the tenant. The department narrowing is applied in the query the RSC issues, so a signed-in viewer who queries PostgREST directly can read placements targeted at another department. If that matters, the follow-up is an RLS predicate that reads `profiles.department_id` for `auth.uid()`. This spec keeps the proposal's design and records the gap rather than widening scope.
- **The media kit overstates the state.** `docs/sponsors/media-kit.md` line 50 says the area is "specified". It is not, until this spec lands, and the line should then point at spec 072.
- **Endorsement risk.** Sponsored content inside a study product can read as the platform vouching for the sponsor. The "Sponsored" label, the external link and the total absence of placements on study pages are the mitigations.
- **Inventory math.** Six live rows is a design cap, not a demand figure. The owner should fix the cap before selling the first campaign, because the page cannot show more than it is built to show.
- **Mobile.** `apps/mobile/src/screens/` has a News screen but no courses or opportunities screen. Desktop wraps the same web build (`apps/desktop/src/main/server.ts` spawns the Next server), so it inherits the tab for free. A placement sold now appears on web and desktop only, and the pitch should say so.
- **Seeding.** With admin UI out of scope, the first campaign's rows are inserted by hand, which is a production write outside any UI. The insert statement in the implementation PR is the only guard.

---

## 7. Open owner decisions

These five are the issue's open questions. They are recorded here unresolved: none of them is settled by this spec, and the implementation should not start before they are answered.

1. **The tab name in both languages.** "Opportunities" / "الفرص والتدريب"? This is one key in `nav.json` and it is the owner's call.
2. **Does the training half include third-party offers that compete with the platform's own paid `/courses`?** If yes, the two need to look clearly different.
3. **Public to guests, or signed in only?** The proposal recommends public, following news, which also means guests only ever see whole-tenant placements.
4. **Is six live entries the right cap?**
5. **Is web plus desktop acceptable for the first campaigns, with mobile later?**

---

## 8. What this spec could not verify

- No spec, schema or component for the per-tenant sponsorship inventory exists in the repo, so §2 follows #451's text rather than an existing implementation.
- No live database was queried. A tenant's production project may already hold tables created outside `supabase/migrations/`; only the migration chain on `main` was read.
- BIS X is registered but not provisioned (`tenants/bis/tenant.config.json` has null Supabase and Vercel refs), so a second tenant's audience is not live today.
- Audience numbers per tenant are still unmeasured per the media kit, so there is nothing behind an inventory size yet.
- Whether the issue author wants guests to see the tab at all (open decision 3).
