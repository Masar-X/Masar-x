# Spec 068 — Link exams to subjects and lectures (#437)

**Type:** feature + prod data backfill (spec-first, I11)
**Branch:** `feat/068-exams-subject-lecture-link` (worktree `../masarx-wt/feat-068-exams-subject-lecture-link`, cut from origin/main `800d5de`)
**Refs:** issue #437 · spec-038 subject anchoring · spec-043 seed purge · spec-037 audit triggers · spec-062 prod-migration runbook
**Numbering:** derived from disk — `specs/` ends at `067-zane-unified-sidebar` on origin/main → next free number = 068. (Primary checkout is 17 commits behind; all paths verified on origin/main.)

---

## 1. Context & problem statement

The 24 exams on the global `/quizzes` page (observed on prod, 2026-12-03) run end-to-end but are linked to no subject or lecture: every lecture page''s Exams panel shows "No exams available for this lecture yet" (header chip "0 Exam"), subject pages list no exams, and the only entry point is the global list.

**Data layer — no DDL needed.** There is no `exams` table: exams are rows of `public.quizzes` (`packages/shared/src/types/database.generated.ts:1448`; DDL `supabase/migrations/20261031000000_baseline.sql:371`). The linkage columns already exist:

- `subject text`, `lecture_id uuid` (FK `quizzes_lecture_id_fkey` → `subject_lectures`, baseline:930), `lecture_key text`;
- `subject_id uuid` (spec-038, `20261107030416_subject_anchoring.sql`: FK `fk_quizzes_subject_id` ON DELETE SET NULL + `tr_sync_subject_id` BEFORE INSERT/UPDATE OF `subject`).

Why the 24 exam rows are unlinked:

1. They were seeded 2026-11-05 from spec-033''s real-exam seed (withdrawn from the repo by spec-043; prod rows retained) — **before** `subject_id` existed.
2. The quiz form stores subject only inside the JSON `description` envelope `{description, department, year, subject}` (`useQuizzesData.ts` insert :160 / update :118 — no subject/lecture pickers), so the `subject` column stays empty for form-created rows and the 038 trigger never fires.
3. The 038 backfill matched `norm_subject_name()` (lower, strip `[\s.\-–_]+` — no `&`/plural handling) against seeded `subjects.name/name_en`, which cannot match exam strings like "Signals and Systems" (seeded "Signals & Systems") or "Data Communications" (seeded "Data Communication"); "Project Management" / "Programming 1" appear to have no subjects row at all (`20261103225128` seeds 4 — final truth via probe). The ledger''s "18/18 non-user quizzes 100%" (2026-11-07) predates later exam rows (035 approval-gate publishes; `20261119215921` retitled 16).

**UI layer — three defects.** `useLectureContent.ts:60-84` scopes quizzes `.eq("subject", <name>).or("lecture_id.eq.<uuid>,lecture_key.eq.<key>")` + broad subject-text fallback + client `matchesLecture` (`packages/shared/src/lectures/index.ts:50`): NULL linkage + subject-string mismatch → 0 rows. `LectureExamsSection`''s "Start Challenge" routes through `onViewContent` → `handleViewContent` (`subjects/[subject]/page.tsx:310-320`), which handles only `video`/`file_url` — **quiz items are a silent no-op** (found during investigation). `SubjectDashboard` (guest/web subject view) has no exams section at all.

## 2. Architecture & design

### 2.0 Probe first (owner-approved, read-only)

Read-only SELECTs on CORE (`jcufigozkhxazjbwhjjm`) via the Supabase MCP route: quizzes (id, title, subject, subject_id, lecture_id, lecture_key, status for non-user rows), subjects (id, name, name_en, name_ar), subject_lectures for candidate subjects. Output feeds the migration''s explicit mapping VALUES and the "Project Management" subject decision. Precedent: spec-062 prod probes (owner-approved).

### 2.1 Migration — one self-asserting, idempotent file

`supabase/migrations/YYYYMMDDHHMMSS_backfill_quiz_exam_linkage.sql`:

1. **Norm-match pass:** canonicalize `subject` to the matching `subjects.name_en` where `norm(q.subject)` equals `norm(name_en)` or `norm(name)` (deterministic `ORDER BY s.created_at NULLS LAST, s.id`, per 038''s `20261108110000` redo) — `tr_sync_subject_id` then assigns `subject_id`.
2. **Explicit alias map (probe-driven VALUES):** the known mismatches ("signals and systems" → "Signals & Systems", "data communications" → "Data Communication", "programming 1" → برمجة 1''s name_en, …). Same canonicalization → trigger sync.
3. **Missing subject row(s):** if the probe confirms absence (expected: "Project Management"), INSERT the subject (owner-gated bilingual values, minimal required columns per probe), then include it in the alias pass.
4. **Optional lecture linkage (probe-driven):** direct `UPDATE quizzes SET lecture_id = <uuid>` only for unambiguous title→lecture matches (direct sets are safe — the trigger fires only on `subject` writes; FK requires an existing `subject_lectures` row). Everything else stays NULL; the subject-level section covers lecture-less exams (midterms/finals) per the issue.
5. **Assertion block:** `RAISE EXCEPTION` if any row still has `subject IS NOT NULL AND subject_id IS NULL`; record before/after counts for the PR.

No DDL → `database.generated.ts` unchanged (no typegen). Side effects expected and documented: `set_quizzes_updated_at` + `tr_audit_quizzes_changes` (`20261107012337`) fire per updated row. **Prod application is the owner runbook** (migrations README rule 2, `supabase-masarx` MCP `apply_migration`, never by hand), staged on the MASNU-X tenant (`rmrzedtoghygshfhxqfp`) first, then CORE — precedent `20261119215921`, ledger 062. All UI changes must degrade gracefully pre-backfill (empty states persist).

### 2.2 Lecture panel data path — `apps/web/src/hooks/useLectureContent.ts`

Contract change: accept the subject''s uuid (the `[subject]` page already resolves the subject row). Primary scope `.eq("subject_id", subjectId)` ANDed with the existing `.or("lecture_id.eq.<id>,lecture_key.eq.<key>")`; keep the broad fetch + client `matchesLecture` as the defensive fallback (semantics unchanged); subject-text query only as last resort. Trap (057): dot-form `.eq` serialization is valid only inside `.or()`.

### 2.3 Lecture Exams panel start flow — `LectureExamsSection.tsx` + `subjects/[subject]/page.tsx`

Quiz cards'' "Start Challenge" gains a dedicated `onStartQuiz(quiz)` → `router.push("/quiz-play/" + quiz.id)` — identical to the global page (`quizzes/page.tsx:246`, route `[locale]/quiz-play/[quizId]`, no query params). The `LectureHero` count chip (`LectureDetailView.tsx:131`, `examItems.length`) then matches the listed exams automatically. RLS already permits anon/student reads of `status=''approved''` rows (baseline:4173/4183, WS5 initplan rewrite `20261129120000`).

### 2.4 Subject page exams section — `SubjectDashboard`

New section listing the subject''s approved quizzes **including lecture-less rows**, ordered `created_at` desc with `quiz_questions(count)` (same shape as `useQuizzesData.ts:33-44`); reuses `QuizGridItem` cards deep-linking `/quiz-play/[quizId]`; section title reuses `subjectPage.exams`; empty state only when the subject has zero exams. New small hook `useSubjectQuizzes(subjectId)` beside `useLectureContent`. Desktop `StudyWorkspace` (already receives quizzes) untouched.

### 2.5 Quiz form future-proofing — `quizzes/_hooks/useQuizFormState.ts` + mutations

Add a subject select (canonical subjects) + optional lecture select scoped to the chosen subject; mutations set `subject` (canonical `name_en`) **and** `subject_id`, plus `lecture_id`/`lecture_key` when chosen. Subject becomes required for new exam rows so linkage holds going forward. i18n: new keys only in namespaces the form already uses (no new namespace → no 3-point registration; the ar/en parity test guards drift).

Latent bugs found during investigation — flagged, **not** fixed here (follow-up issues): `useQuizzesData.ts:157` stale `created_by` comment; `platformRetriever.ts:100` selects `level,semester` absent from generated types/baseline.

### 2.6 Global `/quizzes` — zero changes

Its client-side subject filter (description-JSON meta, `#quiz-filter-subject`) keeps working; "lists all 24" is part of the regression proof. Optional follow-up (not this spec): switch the filter source to the canonical `subject` column post-backfill.

## 3. Behavior preservation & regression strategy

No DDL, no RLS change, no typegen, global page untouched (`quizzes-list.spec.ts` stays green). Pre-backfill prod shows the same empty states; post-backfill the panels populate. `matchesLecture` semantics unchanged. Desktop/mobile untouched (issue is `[Webapp]`; desktop `StudyWorkspace` data flow not modified).

**I17 evidence:** Playwright E2E for touched flows in **ar + en**, with real Before/After screenshots (≤500 KB each) committed as `docs/media/spec-068-before.png` / `docs/media/spec-068-after.png` and embedded in the PR description. `apps/desktop/**` untouched → no desktop rebuild gate.

## 4. Test specification

- **Vitest:** `useLectureContent` subject_id scoping (query shape incl. `.or()` string) + fallback path; `LectureExamsSection` start navigation to `/quiz-play/<id>` + empty-state label; `SubjectDashboard` exams section (linked + lecture-less rows, empty state, deep-links); quiz form mutation payload carries `subject`/`subject_id`/`lecture_id`/`lecture_key` and requires subject.
- **E2E (route-mocked, `helpers/auth.ts` seeded sessions; real-data seeded subject برمجة 1 pattern from `lecture-detail.spec.ts`):** extend `lecture-detail.spec.ts` — linked exams listed, count chip matches, start → `/quiz-play/<id>`; none linked → empty state. New subject-exams section spec (or extend `subjects-catalog.spec.ts`), ar + en. `/subjects` and `/quizzes` are public (proxy gates cover `/profile`, `/quiz-attempts`, `/add-*`, `/admin*` only), so the #56 middleware-wall limitation does not apply.
- **Migration:** self-asserting DO block + before/after probe counts in the PR; staged on MASNU-X tenant, then CORE (owner MCP).

## 5. Atomic execution plan

Gate for every commit (08-precommit): web `tsc` + `eslint` + full vitest green. Identity (I15): commits from this environment require clearing the harness-injected `GIT_AUTHOR_*`/`GIT_COMMITTER_*` env overrides so the machine config identity (`fotedev`) applies — the pre-commit hook independently re-verifies this. **Owner confirmation requested in the approval ask.**

1. `chore(db): backfill quiz subject/lecture linkage (spec 068)` — the migration file (mapping finalized from the probe).
2. `feat(web): scope lecture exams by subject_id and wire start-quiz` — §2.2 + §2.3 + vitest.
3. `feat(web): subject page exams section` — §2.4 + i18n keys + vitest.
4. `feat(web): exam form subject/lecture pickers` — §2.5 + vitest.
5. `test(e2e)+docs: spec-068 coverage, ledger row` — e2e + I17 screenshots + `docs/spec-ledger.md` row + AGENTS.md table row (branch is rebased on current main tip per the #287 hygiene rule).

PR: `feat: link exams to subjects and lectures (spec 068)` — closes #437, embeds before/after + probe evidence; CodeRabbit review; squash merge; owner applies the migration to prod afterwards.

## Owner gates

1. **This spec** (approval ask in progress).
2. **Probe** — read-only SELECTs on CORE via MCP by the agent, or owner-run.
3. **"Project Management" subject row** — default proposal if the probe confirms it absent: INSERT with `name_en` "Project Management" / `name_ar` "إدارة المشاريع" (owner confirms the Arabic name).
4. **Prod migration application** — owner-run per runbook (MASNU-X staging → CORE).

## Non-goals

Answer-key/scoring data (issue Out of scope) · mobile/desktop UI · global `/quizzes` filter rework · the two flagged latent bugs · edge functions.