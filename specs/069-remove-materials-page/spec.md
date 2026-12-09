# Spec 069 — Remove the `/materials` page from Masar X

**Type:** deletion + docs (spec-first, I11)
**Branch:** `feat/069-remove-materials-page` (cut from `origin/main` `3b65568`)
**Refs:** spec-033 (creates the page) · spec-043 (seed purge) · spec-040 (i18n parity tests) · spec-056/057 (web e2e)
**Numbering:** derived from disk — `specs/` ends at `068-exams-subject-lecture-link` on `origin/main` → next free number = **069**.

---

## 1. Context & problem statement

The owner asked, on WhatsApp (2026-12-07 14:11 Cairo): **"Remove materials page from masarx"**.

### What the page is today

`/materials` (`apps/web/src/app/[locale]/materials/`, `"use client"`, 189-line `page.tsx`) is the static Drive-manifest library ported in spec 033: a subject grid filtered by the viewer's profile level + semester, group chips (nested folders), an in-page Google Drive preview iframe, an open-in-Drive action, and a coming-soon state for the 13 stub subjects with no Drive folder.

Its data layer is a **build-time asset only** — no DB tables, no RLS, no admin surface, no API route:

| Piece | Path | Size |
|---|---|---|
| Manifest data | `apps/web/src/lib/materials/manifest.json` | 1,560 lines / 53 KB (20 subjects, 84 files) |
| Accessor | `apps/web/src/lib/materials/index.ts` | 66 lines |
| Zod contract | `DriveFileSchema` … `DriveManifestSchema`, `packages/shared/src/types/schemas/index.ts:128-197` | ~70 lines |

### Why the removal target needs to be pinned by route, not by label

The Arabic sidebar label is **identical** for two different pages: `packages/shared/src/messages/ar/nav.json` has `"subjects": "المواد"` **and** `"materials": "المواد"`. English differs (`Subjects` vs `Materials`). Everything in this spec therefore targets the **`/materials` route** (the Drive-manifest library). The `/subjects` catalog is untouched.

### Not in scope (deliberately unchanged)

- **The 17 exams / 242 questions** seeded from spec 033 live as `quizzes` rows served by `/quizzes` (spec-068 re-linked them to subjects and lectures). Removing the page does not touch them; the library only *linked* to Drive files.
- TRW "training materials" (`trw_materials` table, course detail pages), the `course-materials` storage bucket, and every brand string that says "study materials" (I13 freezes that copy in `docs/BRANDING.md`) — unrelated to this route.
- `packages/shared/src/schedules/*` and its real-data contract test — same doctrine, different feature, stays.

---

## 2. Architecture & design

### 2.1 Delete the route, its components, hook and unit tests

- `apps/web/src/app/[locale]/materials/page.tsx` (189)
- `apps/web/src/app/[locale]/materials/_components/{DriveViewer.tsx (53), GroupChips.tsx (78), SubjectGrid.tsx (65), SubjectIcon.tsx (60)}`
- `apps/web/src/app/[locale]/materials/_hooks/useMaterialsData.ts` (38)
- `apps/web/src/app/[locale]/materials/_hooks/__tests__/useMaterialsData.test.tsx` (74)

Nothing outside this directory imports these files (verified with `rg` over `apps/web/src` and `packages/`).

### 2.2 Delete the data layer

- `apps/web/src/lib/materials/manifest.json`, `apps/web/src/lib/materials/index.ts`.
- Drop the `Drive*` schema block from `packages/shared/src/types/schemas/index.ts:128-197` (`DriveFileSchema`, `DriveGroupSchema`, `DriveSubjectSchema`, `DriveManifestSourceSchema`, `DriveManifestSchema` and their exported types). Consumers are exactly the deleted accessor plus two tests below; nothing else in the monorepo references them.
- `apps/web/src/lib/__tests__/materials-schedules-accessors.test.ts`: delete the `materials manifest` describe block (lines 1-137) and its imports; **keep** the `schedules accessor` describe (line 138+) untouched. Rename the file to `schedules-accessors.test.ts` (optional, keeps the name honest).
- `packages/shared/src/types/schemas/__tests__/drive-schedules.test.ts`: delete the `REAL production data contract` case that reads `apps/web/src/lib/materials/manifest.json` (lines ~207-226); keep the schedules/timetable cases and rename the file to `schedules-schema.test.ts` (optional).

### 2.3 Remove the navigation entry points

- `apps/web/src/components/sidenav/AppNav.tsx:352-357` — drop the `materials` item from `primaryNavItems` (both the desktop rail and the mobile drawer read this array).
- `apps/web/src/components/sidenav/navIcons.ts:24` — drop `materials: FolderOpen` and the now-unused `FolderOpen` import.
- `apps/web/src/components/footer/FooterLinks.tsx:33` — drop the footer quick link and its `FolderOpen` import.
- `apps/web/src/components/__tests__/footerRoutes.test.ts:26` — drop `"/materials"` from the expected route list.

### 2.4 Remove the `materials` i18n namespace

The namespace exists only for this page and its nav label:

- delete `packages/shared/src/messages/ar/materials.json` and `.../en/materials.json`;
- `packages/shared/src/messages/types.ts:53` — drop `"materials"` from `MESSAGE_NAMESPACES`;
- `packages/shared/src/i18n/index.ts:55,109,167,235` — drop the `arMaterials`/`enMaterials` imports and both map entries;
- `apps/web/src/i18n/request.ts:47,100` — drop the two `materials` message loaders;
- `packages/shared/src/messages/{ar,en}/nav.json` — drop the `"materials"` key (only `AppNav` and `FooterLinks` read it).

`packages/shared/src/messages/__tests__/namespaces-parity.test.ts` walks the JSON files on disk against `MESSAGE_NAMESPACES` and the shared registry, so these five edits must land together or that test fails.

### 2.5 Re-point the two middleware tests that use `/ar/materials` as their public-route fixture

- `apps/web/src/lib/__tests__/supabase-proxy.test.ts:188-193`
- `apps/web/src/lib/supabase/__tests__/update-session-matrix.test.ts:243-256`

Both assert "anon user on a non-protected route → 200, no redirect, no PostgREST calls". Swap the fixture path to another public route (`/ar/schedules`). The `proxy.ts` behavior itself does not change — the route was public only because it was never in a protected prefix.

### 2.6 Drop the page from the visual-evidence pipeline

- `apps/web/scripts/visual-evidence.mjs:40` — remove `"materials-ar|/ar/materials"` from the default `ROUTES`.
- `.github/workflows/visual-evidence.yml:129` — remove the `/ar/materials` row from the sticky-comment table.

### 2.7 Permanent redirect so old links do not 404 (owner decision, recommended)

The site is live, so bookmarks, cached SW prefetches and any indexed URL would start hitting the not-found page. Precedent: the deleted `/privacy` route kept resolving through `next.config.mjs:173-186`. Add to `apps/web/next.config.mjs` `redirects()`:

```js
{ source: "/materials", destination: "/subjects", permanent: true },
{ source: "/:locale/materials", destination: "/:locale/subjects", permanent: true },
```

Destination `/subjects` is the closest surviving surface (same Arabic label, subject-scoped study content). If the owner prefers a hard 404, this section is dropped and §2.5-2.6 still stand.

### 2.8 Docs, ledger, changelog

- `README.md:42` — delete the "Exam materials library" feature bullet (the screenshot alt text on line 21 and the license paragraph on line 246 are generic and stay).
- `docs/FEATURES.md:37-38` — retitle the section to "Schedules" and drop the `/materials` bullet; keep line 4 and line 25 (brand order, frozen by I13).
- `docs/agents/references/04-architecture.md:26` — "`/schedules` weekly cohort timetables (static JSON)"; drop the `/materials` clause.
- `docs/agents/references/05-repo-layout.md` — drop `— /materials, /schedules` from the `apps/` comment.
- `docs/agents/references/13-automation-testing.md:126` — drop `materials` from the web-e2e inventory.
- `NOTICE.md:34-36` — the reserved-rights clause names `apps/web/src/lib/materials/manifest.json`; repoint it to the Drive corpus itself (the file no longer exists in the repo).
- `CHANGELOG.md` — entry under the current unreleased section.
- `docs/spec-ledger.md` — new row for 069 (docs-only PR after merge, per the house rules).

### 2.9 Open owner decisions

1. **Full delete vs nav-only hide.** This spec is the full delete. The minimal alternative is §2.3 only (hide from sidebar + footer, keep the route reachable by URL) — one commit, ~20 lines, fully reversible. Ask which one before implementing.
2. **Redirect on/off** (§2.7).
3. **Keep or drop the `Drive*` Zod schemas.** They have no other consumer, so this spec drops them; keeping them costs nothing but leaves dead contracts in the shared package.

---

## 3. Behavior preservation & regression strategy

- No DB migration, no RLS, no API route, no auth or middleware change: the page was a client component over a build-time JSON asset.
- `/subjects`, `/schedules`, `/quizzes`, `/courses`, `/ai-assistant` are untouched; the sidebar keeps eight primary items (nine on mobile).
- TypeScript is the safety net: any surviving import of `@/lib/materials`, `DriveSubject`/`DriveManifest`, or `useTranslations("materials")` fails `pnpm typecheck`.
- The mechanical i18n parity test pins the namespace removal; `scripts/check-spec-prefixes.mjs` pins 069 as unused before this spec.
- Deleted tests covered only the deleted page (e2e `materials.spec.ts`, `useMaterialsData`, the manifest real-data contract), so coverage loss is bounded to removed code.

## 4. Test specification

**Removed:** `apps/web/e2e/materials.spec.ts` (3 tests), `useMaterialsData.test.tsx` (5 cases), the `materials manifest` describe block, the manifest real-data contract case.

**Kept/adjusted:** `schedules accessor` describe and the timetable real-data contract (unchanged); footer route list minus `/materials`; the two middleware public-route cases re-pointed to `/ar/schedules`.

**Added:**
- unit: assert `primaryNavItems` (via the rendered sidenav test if one exists, otherwise a `footerRoutes`-style list assertion) no longer contains `materials`;
- unit: import `next.config.mjs` and assert the two `/materials` redirect entries (only if §2.7 is approved);
- e2e smoke: `GET /ar/materials` → 307 to `/ar/subjects` (only if §2.7 is approved), otherwise 404.

**Gates (per `08-precommit.md`):** `pnpm typecheck`, `pnpm lint`, `pnpm test`; `pnpm --filter web test:e2e` for the sidenav + footer flows in `ar` and `en`; I17 before/after screenshots of the sidebar rail and footer (`docs/media/` ≤500 KB each) since this is a visible chrome change.

## 5. Atomic execution plan

1. `chore(materials): delete the /materials route, components and hook` — §2.1.
2. `chore(materials): delete the Drive manifest, accessor and Drive* schemas` — §2.2, with the two test files trimmed in the same commit so the suite stays green.
3. `chore(materials): drop the materials nav, footer and i18n namespace` — §2.3 + §2.4 in one commit (parity test is all-or-nothing).
4. `test: re-point middleware public-route cases` — §2.5.
5. `chore(ci): drop materials from visual-evidence routes` — §2.6.
6. `feat(routing): permanent redirect /materials → /subjects` — §2.7, only if approved.
7. `docs: remove /materials from README, FEATURES, architecture, NOTICE, CHANGELOG` — §2.8.

Each commit runs the full gate list before the next. Ledger row lands in the follow-up docs-only PR after the squash merge.

## 6. Risks

- **Wrong target.** The Arabic label collision (§1) means the owner may have meant a different surface; confirm full-delete vs hide and the route before touching code.
- **Stale links.** Without §2.7, any shared/indexed `/materials` URL 404s; with it, users land on `/subjects` and may expect Drive files there.
- **Spec-033 provenance.** The page is the only in-app entry to the Drive corpus; the manifest is the only machine-readable copy of that catalog in the repo. If the catalog matters later, it must be recovered from git history (spec-043 shows how costly that is).
