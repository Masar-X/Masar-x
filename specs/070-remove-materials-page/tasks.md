# Spec 070 — tasks

Checklist for `feat/070-remove-materials-page`. Every commit runs `pnpm typecheck && pnpm lint && pnpm test` before the next one.

## 0. Before code (owner gate)

- [ ] Owner confirms **full delete** (this spec) vs **nav-only hide** (§2.3 alone).
- [ ] Owner confirms the redirect choice (§2.7): permanent `/materials` → `/subjects`, or hard 404.
- [ ] Owner confirms dropping the `Drive*` Zod schemas (§2.2) rather than leaving them unused.

## 1. Route + components + hook

- [ ] Delete `apps/web/src/app/[locale]/materials/page.tsx`
- [ ] Delete `_components/DriveViewer.tsx`, `GroupChips.tsx`, `SubjectGrid.tsx`, `SubjectIcon.tsx`
- [ ] Delete `_hooks/useMaterialsData.ts`
- [ ] Delete `_hooks/__tests__/useMaterialsData.test.tsx`
- [ ] `rg -n "@/lib/materials|useMaterialsData|materials/_components" apps/web/src` → no hits

## 2. Data layer

- [ ] Delete `apps/web/src/lib/materials/manifest.json`
- [ ] Delete `apps/web/src/lib/materials/index.ts`
- [ ] Drop `DriveFileSchema` … `DriveManifestSchema` block (`packages/shared/src/types/schemas/index.ts:128-197`)
- [ ] `apps/web/src/lib/__tests__/materials-schedules-accessors.test.ts`: remove the materials describe + imports, keep the schedules describe (rename file to `schedules-accessors.test.ts`)
- [ ] `packages/shared/src/types/schemas/__tests__/drive-schedules.test.ts`: remove the manifest real-data case, keep the timetable cases (rename file to `schedules-schema.test.ts`)
- [ ] `pnpm --filter @masarx/shared test` green

## 3. Nav + footer + i18n (one commit)

- [ ] `AppNav.tsx`: drop the `materials` item from `primaryNavItems`
- [ ] `navIcons.ts`: drop `materials` and the unused `FolderOpen` import
- [ ] `FooterLinks.tsx`: drop the `/materials` link and unused `FolderOpen` import
- [ ] `components/__tests__/footerRoutes.test.ts`: drop `"/materials"`
- [ ] Delete `packages/shared/src/messages/{ar,en}/materials.json`
- [ ] `messages/types.ts`: drop `"materials"` from `MESSAGE_NAMESPACES`
- [ ] `packages/shared/src/i18n/index.ts`: drop both imports and both map entries
- [ ] `apps/web/src/i18n/request.ts`: drop both loaders
- [ ] `messages/{ar,en}/nav.json`: drop the `"materials"` key
- [ ] `namespaces-parity.test.ts` green

## 4. Middleware fixtures

- [ ] `supabase-proxy.test.ts`: `/ar/materials` → `/ar/schedules`
- [ ] `update-session-matrix.test.ts`: `/ar/materials` → `/ar/schedules`, rename the test title
- [ ] `pnpm test` green

## 5. e2e + visual evidence

- [ ] Delete `apps/web/e2e/materials.spec.ts`
- [ ] `apps/web/scripts/visual-evidence.mjs`: drop `materials-ar|/ar/materials`
- [ ] `.github/workflows/visual-evidence.yml`: drop the `/ar/materials` table row
- [ ] `pnpm --filter web test:e2e -- sidenav footer` (ar + en, desktop + mobile) green

## 6. Redirect (if approved)

- [ ] `apps/web/next.config.mjs` `redirects()`: add `/materials` and `/:locale/materials` → `/subjects`
- [ ] Unit test asserting both entries
- [ ] Manual: `curl -I localhost:3000/ar/materials` → 308/307 to `/ar/subjects`

## 7. Docs

- [ ] `README.md:42` feature bullet removed
- [ ] `docs/FEATURES.md:37-38` section retitled, `/materials` bullet removed (lines 4 and 25 stay — I13 brand copy)
- [ ] `docs/agents/references/04-architecture.md:26` updated
- [ ] `docs/agents/references/05-repo-layout.md` `apps/` comment updated
- [ ] `docs/agents/references/13-automation-testing.md:126` e2e inventory updated
- [ ] `NOTICE.md:34-36` repointed to the Drive corpus (file no longer in the repo)
- [ ] `CHANGELOG.md` entry
- [ ] I17 before/after screenshots of sidebar rail + footer in `docs/media/`

## 8. After merge

- [ ] `docs/spec-ledger.md` row for 070 in a docs-only PR (squash SHA + PR number)
