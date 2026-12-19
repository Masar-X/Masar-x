# Spec 075 — Content reporting and takedown

**Type:** spec only (docs, I11 spec-first). No code, no migration, no route in this PR.
**Branch:** `docs/458-content-policy` carries the spec itself; the implementation card gets its own branch (do not reuse this one).
**Refs:** #458 (parent issue) · `docs/CONTENT-POLICY.md` (the policy this spec enforces, same PR) · spec 071 (official vs community material — the provenance boundary this spec reports against) · spec 072 (format template)
**Numbering:** derived from disk, per `docs/agents/references/10-spec-first.md`. `specs/` ends at `073` on current `main`, and `074` is reserved for the student-progress spec in flight, so this spec takes **075**. `scripts/check-spec-prefixes.mjs` stays green because `075` is unique.

---

## 1. Context & problem statement

`docs/CONTENT-POLICY.md` (same PR) commits the platform to a report route on every material page, attribution on linked or excerpted items, and a takedown within a day of a report. Today the product has only a partial version of that, and none of it reaches most material surfaces.

### 1.1 What the code says today (read on `main` `e382dd0c`)

- **One report-like surface exists: the appeals modal.** `public.appeals` (`baseline.sql:220`) holds `content_id`, `content_type` (check: `summary | news`, baseline.sql:232), `reason`, `description`, `status` (default `pending`), `created_by`, `content_title`, `reviewed_by`. RLS: any authenticated user can insert their own row, read their own or admin rows, and only `is_admin()` updates or deletes (baseline.sql:3935-3939). `AppealFormModal.tsx` requires a signed-in user and offers `inaccurate_content | copyright_violation | inappropriate_content | spam | other` — copyright is already a named reason.
- **The modal sits on two surfaces only.** Summary detail (`SummaryDetailClient.tsx:427`) and news (`NewsClient.tsx:466`). Lecture videos and files (`public.videos`, `public.files`) and quizzes have no report surface, and the appeals `content_type` check refuses them at the database.
- **An admin queue exists for appeals.** The admin shell's "Moderation & System" group carries an appeals tab (`apps/web/src/lib/admin-shell/navigation.ts`, `AppealsTab.tsx`): pending/reviewed/closed filters, search, pagination, accept/reject/delete handlers.
- **Takedown has no semantics.** `summaries.status` and `quizzes.status` check against `pending | approved | rejected` (baseline.sql:194, :388); `videos` and `files` carry no status column at all, and their public reads are unconditional — `"Anyone can view videos" USING (true)` (baseline.sql:4244), `"Anyone can view files" USING (true)` (baseline.sql:4095). An accepted report today changes nothing about the material it names, and nothing in the record says who took an action or when.
- **The uploader record exists.** All four material tables carry `user_id` (summaries additionally `contributor_name`), so "who uploaded what" is already answered; what is missing is the action record on top of it.

### 1.2 The gap against the policy

1. **Coverage.** Three of the five material surfaces cannot be reported; the database itself refuses the row.
2. **Takedown.** There is no material state a takedown can set for videos/files, no widened value for summaries/quizzes, and no one-click path that both hides the material and records the action.
3. **The record.** A takedown within a day must be auditable (policy §Reports and takedown); today the link between a report and the action taken on the material does not exist.

## 2. Scope & non-goals

### Scope (first version)

- A `content_reports` table with RLS mirroring the appeals pattern.
- One shared report modal, mounted on **every material page**: summary detail, lecture videos panel, lecture files panel, quiz detail/play, and news articles.
- A reports tab in the admin shell's "Moderation & System" group, with a one-click takedown that both hides the material and closes the report with `action = 'takedown'`, `reviewed_by`, `reviewed_at`.
- Takedown state changes on the four material tables (§3.3).
- i18n `ar`/`en` for every new user-facing string.

### Non-goals

- No legal opinion and no legal-claim handling workflow (#458 out of scope).
- No automated copyright-detection system (#458 out of scope).
- No change to the appeals table, modal or tab — the uploader-dispute flow stays exactly as it is (merging the two queues is an open decision, not a v1 refactor).
- No attribution UI: provenance display is spec 071's two-view surface; this spec only makes items reportable.
- No TRW course materials (`course_files`, `course_videos`, `course_summaries`) — open decision 3.
- No uploader notification on takedown — open decision 6.

## 3. Architecture & design

### 3.1 The report route on every material page

One shared `ReportContentModal` (pattern-lifted from `AppealFormModal`: signed-in required, reason select, optional description, TanStack mutation) and one `ReportContentButton` placed on the five surfaces. The mount captures `content_type`, `content_id` and `content_path` (the route to the material, for the admin queue's deep link). A guest pressing the button gets the sign-in prompt the appeals modal already uses — reports are signed-in only (open decision 4 records the alternative).

| surface | mount | content_type |
| --- | --- | --- |
| Summary detail | `apps/web/src/app/[locale]/summaries/[summaryId]/SummaryDetailClient.tsx` | `summary` |
| Lecture videos panel | `apps/web/src/components/subject/LectureContentModal.tsx` videos tab | `video` |
| Lecture files panel | same modal, files tab | `file` |
| Quiz detail/play | `apps/web/src/app/[locale]/quiz-play/[quizId]` | `quiz` |
| News article | `apps/web/src/app/[locale]/news` article view | `news` |

### 3.2 Data model

One table, added by a timestamped migration following the latest one on `main`: `supabase/migrations/<ts>_content_reports.sql`.

| column | type | note |
| --- | --- | --- |
| `id` | uuid pk | `gen_random_uuid()` |
| `content_type` | text | check in (`summary`, `video`, `file`, `quiz`, `news`) |
| `content_id` | uuid | the reported row |
| `content_path` | text | client-supplied route for the queue's deep link; display data only, never access control |
| `content_title` | text | denormalized for the queue, as `appeals.content_title` does |
| `reason` | text | check in (`copyright`, `inaccurate`, `inappropriate`, `spam`, `other`) — the appeals vocabulary with copyright first-class |
| `description` | text | nullable, what the reporter saw |
| `status` | text | check in (`pending`, `reviewed`, `actioned`, `dismissed`), default `pending` |
| `action` | text | nullable, `takedown` when the material was taken down |
| `created_by` | uuid | the reporter, `auth.uid()` on insert |
| `reviewed_by` | uuid | nullable |
| `reviewed_at` | timestamptz | nullable |
| `created_at`, `updated_at` | timestamptz | `update_updated_at_column()` trigger |

RLS mirrors the appeals policies (baseline.sql:3935-3939):

```sql
CREATE POLICY content_reports_insert_own ON public.content_reports
  AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
CREATE POLICY content_reports_select_own_or_admin ON public.content_reports
  AS PERMISSIVE FOR SELECT TO authenticated
  USING (created_by = auth.uid() OR is_admin());
CREATE POLICY content_reports_update_admin ON public.content_reports
  AS PERMISSIVE FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY content_reports_delete_admin ON public.content_reports
  AS PERMISSIVE FOR DELETE TO authenticated USING (is_admin());
```

One index on `(status, created_at desc)` for the queue. `pnpm types:generate` runs in the same commit so `database.generated.ts` matches (invariant I2); a `ContentReportSchema` lands beside the other Zod schemas in `packages/shared/src/types/schemas/index.ts`.

### 3.3 The fast takedown path

The queue's "Take down" action performs the material state change and the report update, then the row shows `actioned`. The material state change per table:

- **summaries** — `status → 'removed'`. `summaries_status_check` (baseline.sql:194) widens to include `removed`. The public read policy is `status = 'approved'` (baseline.sql:4213), so the row disappears from every public list with no policy edit; `summaries_status_guard` (baseline.sql:1686) already restricts status changes to admins, which is exactly the takedown actor. The uploader keeps seeing their own row (`summaries_select_own_or_admin`), so a wrongly reported summary is findable and restorable.
- **quizzes** — `status → 'removed'`, `quizzes_status_check` (baseline.sql:388) widened the same way; the public policy is approved-only (baseline.sql:4173).
- **videos / files** — both gain `removed_at timestamptz null`; the two unconditional public read policies gain `AND removed_at IS NULL` (baseline.sql:4095, :4244). No uploader-facing view exists for these tables, so the material simply leaves the lecture panel.
- **news** — `is_active = false` through the existing `news_manage_admin` policy (baseline.sql:4117); no schema change.

The two writes (material + report) go through the admin's Supabase session from the client, the way `AppealsTab`'s accept/reject handlers do today — no edge function in v1. The non-atomicity is recorded in §7.

### 3.4 The admin queue

A `reports` tab joins the "Moderation & System" group: `AdminTabId` gains `reports`, `navigation.ts` gains the item (icon: `Flag` is already imported for appeals — reports take `ShieldAlert` or similar), and the pending count rides the existing badge mechanism. `ReportsTab` follows `AppealsTab`'s shape — status filter (`pending | reviewed | actioned | dismissed`), search, pagination, cards — and each card carries the reason (copyright visually distinct), the content title, a deep link from `content_path`, and three actions: **Take down** (pending → actioned + material change), **Dismiss** (pending → dismissed), **Mark reviewed**. Whether the tab follows the narrower `is_doctor_or_admin()` gate or the broader `is_admin()` is open decision 2.

### 3.5 i18n

One new namespace `contentReports` in `packages/shared/src/messages/{ar,en}/`. The five wiring edits land together or `namespaces-parity.test.ts` fails: the two namespace files, `MESSAGE_NAMESPACES` in `messages/types.ts`, both imports/maps in `packages/shared/src/i18n/index.ts`, and both loaders in `apps/web/src/i18n/request.ts`. Where the wording matches, translations reuse the `appeals` namespace's reason strings; the copyright reason gets its own ar wording ("انتهاك حقوق النشر") distinct from the appeal sense.

## 4. Behavior preservation & regression strategy

- The appeals table, `AppealFormModal`, `AppealsTab` and their tests are untouched; the shared modal is a new component, not a refactor of the old one.
- The migration is additive: one `CREATE TABLE`, two widened check constraints (additive values — no existing value leaves the sets), one nullable column on two tables, two read-policy rewrites. Pre-existing rows all have `removed_at IS NULL`, so visibility is unchanged byte-for-byte on day one.
- Student-facing routes change only by gaining a button; the admin shell gains one item. No auth flow, rate limit or AI path changes.
- `pnpm types:generate` keeps the `Database` types honest end to end (I2); the new Zod schema is the single contract (I2).
- `scripts/check-spec-prefixes.mjs` pins `075` as used by exactly this spec.

## 5. Test specification

**Unit.** `ContentReportSchema`: rejects an unknown `content_type`/`reason`/`status`. `ReportContentModal`: guest guard, reason required, copyright reason present, submits `content_type`/`content_id`/`content_path`. `ReportsTab`: filters, takedown issues both writes with the material change and the report update, dismiss writes the report only, the copyright reason renders its distinct badge.

**RLS.** A case in `supabase/tests/rls-verify.sql`: a reporter inserts their own row; another authenticated user cannot read it; admin reads all; a non-admin cannot update; an admin takedown flips a summary to `removed` and the anon SELECT loses that row; a video/file with `removed_at` set vanishes from the anon SELECT.

**E2E.** `apps/web/e2e/content-reports.spec.ts` in both locales with `**/rest/v1/**` mocked: the button on the summary detail page, the modal flow, the success state; the admin queue renders a pending report and performs takedown.

**Gates** (per `docs/agents/references/08-precommit.md`): `pnpm -r typecheck`, `pnpm lint`, `pnpm test`, targeted e2e. I17 applies — the button, the modal and the queue tab are UI, so the implementation PR links before/after Playwright evidence for both locales per `14-docs-media.md` (linked, never committed).

## 6. Atomic execution plan

1. `feat(db): content_reports table, RLS and takedown state` — migration (§3.2, §3.3), `pnpm types:generate` in the same commit, rls-verify case (§5).
2. `feat(shared): ContentReportSchema` — schema + unit tests (§3.2, §5).
3. `feat(web): report route on every material page` — modal, button, the five mounts, the `contentReports` namespace with all five wiring edits in one commit (§3.1, §3.5).
4. `feat(web): reports queue and takedown actions` — nav item, `ReportsTab`, the three actions and the badge (§3.4).
5. `test(web,e2e): content-reports flows` — e2e both locales + I17 evidence (§5).

Each commit runs the full gate list before the next.

## 7. Risks

- **The takedown is two writes.** Material change and report update are not atomic over PostgREST. The failure direction is safe — the material is already down, and the queue shows the report for the admin to close — but it must be documented in the queue's own behavior.
- **`content_path` is client-supplied.** It deep-links the queue only; the takedown acts on `content_type` + `content_id`. If the path is stale or wrong, the fallback is the title plus the admin's own navigation.
- **`removed` vs `rejected` must not blur.** Existing quality-rejection flows keep their meaning; the widened check adds a value, it does not re-purpose one. The upload record plus the report row keep the two distinguishable in the audit.
- **Duplicate reports.** One reporter can stack the queue with the same material; a partial unique index on `(content_type, content_id, created_by)` where `status = 'pending'` prevents it — open decision 5.

## 8. Open owner decisions

These are recorded unresolved; implementation does not start before they are answered (I11).

1. **`removed` status vs reusing `rejected`** for summaries/quizzes takedowns. The spec proposes `removed` so a quality rejection and a rights takedown stay distinguishable in the audit record.
2. **Who takes down:** `is_doctor_or_admin()` (spec 071's boundary, excludes `student_admin`) or the broader `is_admin()` that the appeals queue uses today.
3. **Do TRW course materials join v1?** `course_files`/`course_videos`/`course_summaries` are instructor-provided by construction; the spec leaves them out and the decision names the follow-up.
4. **Signed-in reports only** (the spec's proposal, mirroring the appeals modal) or anonymous reports with rate limiting.
5. **One pending report per reporter per material** (partial unique index) — yes/no.
6. **Does the uploader get notified** on takedown (the `notifications` table exists) or is the queue plus the upload record enough for v1?

## 9. What this spec could not verify

- No live database was queried; the migration chain on `main` is the only source read (same posture as spec 072). A tenant's production project may hold tables created outside `supabase/migrations/`.
- The exact authenticated SELECT policy names for `videos`/`files` were not enumerated (only their public ones are cited above); the implementation PR re-reads the baseline around the cited lines before rewriting any policy.
- Whether the appeals tab currently renders for `student_admin` was not traced through the admin gate; open decision 2 depends on it.
- The queue badge's cost is estimated (one indexed count), not measured.
