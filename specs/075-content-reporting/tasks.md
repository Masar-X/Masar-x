# Spec 075 — tasks

Checklist for the implementation card that follows this spec (branch name not fixed yet; do not reuse `docs/458-content-policy`, which carries the spec itself).

Every commit runs `pnpm -r typecheck && pnpm lint && pnpm test` before the next one.

## 0. Before code (owner gate)

Nothing here starts until §8 of the spec is answered. The spec is approved or amended first, per I11.

- [ ] Owner answers open decision 1: `removed` status vs reusing `rejected` for summaries/quizzes takedowns.
- [ ] Owner answers open decision 2: who takes down — `is_doctor_or_admin()` or `is_admin()`.
- [ ] Owner answers open decision 3: do TRW course materials join v1.
- [ ] Owner answers open decision 4: signed-in reports only, or anonymous with rate limiting.
- [ ] Owner answers open decision 5: one pending report per reporter per material (partial unique index).
- [ ] Owner answers open decision 6: uploader notification on takedown, or queue + upload record only.

## 1. Database

- [ ] `supabase/migrations/<ts>_content_reports.sql`: `content_reports` table (§3.2 column table), `content_type`/`reason`/`status` checks, `update_updated_at_column()` trigger, index on `(status, created_at desc)`
- [ ] Same migration: `summaries_status_check` and `quizzes_status_check` widened with `removed` (additive), `videos.removed_at` and `files.removed_at` added (nullable timestamptz)
- [ ] Same migration: `"Anyone can view videos"` and `"Anyone can view files"` re-created with `AND removed_at IS NULL` — re-read the baseline around baseline.sql:4095 and :4244 first (§9 note) and keep every other policy untouched
- [ ] RLS on `content_reports`: insert-own, select own-or-admin, update-admin, delete-admin (§3.2 SQL)
- [ ] `pnpm types:generate` in the same commit, so `packages/shared/src/types/database.generated.ts` matches
- [ ] `supabase/tests/rls-verify.sql` case: reporter inserts own; other authenticated cannot read; admin reads all; non-admin cannot update; admin takedown removes a summary from the anon SELECT; a `removed_at` video/file vanishes from the anon SELECT (§5)

## 2. Shared contract

- [ ] `ContentReportSchema` beside the other Zod schemas in `packages/shared/src/types/schemas/index.ts` (enums for `content_type`/`reason`/`status`)
- [ ] Unit tests for the schema, including the three rejection cases
- [ ] `pnpm --filter @masarx/shared test` green

## 3. Report route on every material page (one commit)

- [ ] `apps/web/src/components/content/ReportContentModal.tsx`: signed-in guard, reason select (copyright first-class), optional description, TanStack mutation, captures `content_type`/`content_id`/`content_path` (§3.1)
- [ ] `ReportContentButton` mounted on all five surfaces: summary detail (`SummaryDetailClient.tsx`), lecture videos tab, lecture files tab (`LectureContentModal.tsx`), quiz detail/play, news article (§3.1 table)
- [ ] Guest press shows the sign-in prompt (the appeals modal's pattern)
- [ ] `packages/shared/src/messages/{ar,en}/contentReports.json`: new namespace
- [ ] The five wiring edits together: `messages/types.ts` (`MESSAGE_NAMESPACES`), `packages/shared/src/i18n/index.ts` (imports + maps), `apps/web/src/i18n/request.ts` (both loaders)
- [ ] `namespaces-parity.test.ts` green
- [ ] Zero edits to `AppealFormModal.tsx`, `AppealsTab.tsx` and their tests (§4 non-goals)

## 4. Admin queue and takedown

- [ ] `AdminTabId` gains `reports`; `navigation.ts` gains the item in the "Moderation & System" group with the pending-count badge (§3.4)
- [ ] `ReportsTab` following `AppealsTab`'s shape: status filter, search, pagination, cards with reason (copyright badge distinct), title, `content_path` deep link (§3.4)
- [ ] **Take down** action: material change per §3.3 (summaries/quizzes `status → 'removed'`; videos/files `removed_at`; news `is_active = false`) + report → `actioned` with `action`, `reviewed_by`, `reviewed_at`
- [ ] **Dismiss** and **Mark reviewed** actions write the report only
- [ ] The gate role matches open decision 2's answer
- [ ] Client unit tests: takedown issues both writes in the documented order, dismiss writes the report only, filters work (§5)

## 5. Tests and evidence

- [ ] `apps/web/e2e/content-reports.spec.ts`: both locales, `**/rest/v1/**` mocked — button on summary detail, modal flow, success state; admin queue renders a pending report and performs takedown (§5)
- [ ] `pnpm --filter web test:e2e -- content-reports` green
- [ ] I17 before/after Playwright evidence for both locales, linked in the PR description per `14-docs-media.md` — never committed
- [ ] `node scripts/check-spec-prefixes.mjs` green with `075` on disk

## 6. Ledger closure (after merge)

- [ ] `docs/spec-ledger.md` row for `075-content-reporting` flips from **Spec open** to the merged state with the squash SHA, PR number and date, and names what the follow-up (if any of §8's answers spawn work) carries
