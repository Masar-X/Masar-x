# Spec 074 — Student progress numbers: a "My numbers" section on /profile

**Type:** spec + implementation in one branch (approved brief: issues/500.json Proposal)
**Branch:** `feat/500-student-progress-numbers`, cut from `origin/main` `e382dd0c`
**Refs:** #500 · spec 030 (attempt lifecycle) · spec 056 (e2e middleware wall) · spec 057 (shadcn tokens) · spec 062 (RLS initplan shapes, `idx_quiz_attempts_user_created`) · spec 063 (render hygiene) · #421 (user-scoped query keys)
**Numbering:** derived from disk per `docs/agents/references/10-spec-first.md`. `specs/` ends at `073-per-tenant-sponsorship-inventory`, so this spec takes **074**. `scripts/check-spec-prefixes.mjs` stays green because `074` is unique.

---

## 1. Context & problem statement

#500: a signed-in student can see one exam at a time and a flat list of past attempts, but nowhere a picture of themselves — how many exams they finished, their average and best score, which subjects those attempts came from, how much material they marked complete, and whether that is moving over the last four weeks. Every input is already stored (`quiz_attempts`, `quizzes.subject`, `user_progress`, `profiles.level/semester`); the gap is aggregation, not capture.

The smallest first version, per the approved brief: one "My numbers" section on /profile, no new tables, no migration, no RPC — the two user-scoped reads a student can already run under existing RLS. Out of scope (issue): leaderboards, streaks, AI commentary, notifications about progress, any grading/attempt-lifecycle change, mobile parity.

A spec is required (`docs/agents/references/10-spec-first.md` triggers): a new feature spanning more than one component (section + hooks + shared helpers + i18n).

## 2. Architecture & design

### 2.1 Read path: two user-scoped queries, no RPC, no migration

- `quiz_attempts`: select `id, quiz_id, score, total_questions, finished_at, created_at, quizzes(subject)`, filtered `.eq("user_id", userId)`, ordered `created_at desc`. RLS: `user_id = (select auth.uid())` (ws5 batch `20261129120000_ws5_db_batch.sql`). No `gte` window: a student's attempts are few, trend buckets are computed client-side, and the composite `(user_id, created_at DESC)` index (spec 062) serves the scan; a SQL window filter can be added later if volumes demand it.
- `user_progress`: select `content_id`, `.eq("user_id", userId)`. RLS: `user_progress_select_own`.
- Both run in one `Promise.all` inside a single React Query `queryFn` (spec 060 hydration hygiene — no client waterfalls off /profile mount).
- The subjects catalog comes free from the existing `useSubjects()` cache (level+semester scoped, staleTime 5 min) — no new subjects query. Lecture counts: ONE `subject_lectures.select("subject").in("subject", names)` grouped client-side — never a per-subject loop.
- Why not the issue's single-RPC alternative: a SECURITY DEFINER read function bypasses RLS, so every internal query must re-state an explicit `user_id = auth.uid()` predicate or it leaks cross-student rows; it also adds a migration, the db-verify gate and a types regeneration. The two-query path has zero schema surface and both reads already have serving policies + indexes. Revisit only if measured payload/latency says otherwise.

### 2.2 Pure helpers — `packages/shared/src/progress/index.ts`

No React, no Supabase; the web hook maps PostgREST rows into the input shape `{ score, total_questions, finished_at, created_at, subject }` (`subject` from the `quizzes(subject)` embed; null when the quiz row is gone or has no subject — old/local quick quizzes).

- `summarizeAttempts(rows)` → `{ finishedCount, averagePercent, bestPercent }`. Finished = `finished_at` set (attempts are inserted unscored; grading writes score/total/finished_at atomically — spec 030). Percent = `total_questions > 0 ? round(score/total*100) : null`; average/best over finished attempts with a percent; null when none.
- `distinctSubjects(rows)` → distinct non-null subject names (attempts with no subject stay unattributed; they still count toward exams).
- `completionRatio(completed, total)` → `total > 0 ? round(completed/total*100) : null`. May exceed 100 — see §7 decision 3.
- `weeklyTrend(rows, { weeks = 4, now })` → rolling 7-day buckets ending at `now`, oldest-first: bucket k covers `(now-(k+1) weeks, now-k weeks]`; `attempts` counts all rows keyed on `created_at`; `averagePercent` averages FINISHED rows only (an unfinished start has no score); attempts older than the window are excluded from the trend (not from the totals); future-stamped rows clamp into the current bucket (clock skew).

### 2.3 Hooks (web) — the #421 user-scoped convention

- `apps/web/src/hooks/useMyNumbers.ts`: `useAuth()` user id; `queryKey: ["my-numbers", userId]`; staleTime 5 min / gcTime 10 min; early `return null` without querying when signed out; `Promise.all` of the two reads; throws on supabase errors. AuthContext's identity-switch block gains `queryClient.removeQueries({ queryKey: ["my-numbers"] })` so a switch never serves the previous account's numbers (the exact #421 bug class).
- `apps/web/src/hooks/useSubjectLectureCounts.ts`: one `.in()` read keyed `["subject-lectures", names]`, enabled only when the catalog has names; `subject_lectures` is public-read, so the key is not user-scoped.

### 2.4 The section

`apps/web/src/components/profile/MyNumbersSection.tsx` — props-free like `<NotificationsSection />`, rendered on the profile page between `<AcademicPathSection>` and `<ExtraAssetsSection>`. Visuals copy `ActivityLogSection` (T-011b): `<section>` + h2 with the brand-blue bar, tiles `p-7 bg-slate-50 dark:bg-white/[0.02] rounded-[2.5rem] border border-slate-100 dark:border-white/5`, dark-mode safe, no backdrop-filter (the index.css `.modern-card` note). Layout: three stat tiles (exams finished / average score / best score), two tiles (subjects attempted with the "of {count} this term" hint / material with both counts visible), one trend card listing the four week buckets. Aggregation memoized (spec 063). Loading and error render em-dash placeholders — sibling sections carry no spinners and the page already gates on authLoading. When there are no attempts and no progress rows the section shows an honest empty line instead of zero-tiles.

### 2.5 i18n

A `myNumbers` block under the existing `profile` namespace in `packages/shared/src/messages/{ar,en}/profile.json` — no new namespace, no `types.ts` change. Per-key ar/en parity (incl. `{count}`/`{percent}` placeholder sets) is enforced by the shared namespaces-parity test. Numbers render as plain Latin digits in both locales (the documented Intl ar-compact behavior).

### 2.6 What this does not change

No table/migration/RPC/policy; no grading or attempt-lifecycle change; /quiz-attempts untouched; no nav/footer/manifest edits; mobile ships nothing new in this pass (the helpers are shared-ready for it later). All user-facing strings go through the profile namespace — no hardcoded Arabic.

## 3. Behavior preservation & regression strategy

- The profile page gains one section; every other section, gate and footer action renders exactly as before (the page tests keep passing unchanged except the added slot assertion).
- The existing-file edits are all additive: two i18n JSON blocks, one exports entry, one vitest alias, one AuthContext `removeQueries` line, one page import + JSX line, one CHANGELOG line, one ledger row.
- The AuthContext change only ADDS a cache drop; the existing #421 tests keep pinning the trw keys, and the extended test pins the new key.
- TypeScript and the parity test are the drift nets: a malformed helper signature or a missing locale key fails typecheck/tests.

## 4. Test specification

- Unit (`packages/shared/src/progress/__tests__/progress.test.ts`): summarize empty / mixed finished+unfinished / total_questions 0 excluded / rounding / best; distinctSubjects null+empty filtering; completionRatio zero denominator, >100 preserved, rounding; weeklyTrend boundaries — exactly 7d → next bucket, 7d−1ms → current, exactly 21d → weeksAgo 3, exactly 28d → excluded, 28d−1ms → weeksAgo 3, future → current bucket, finished-only averages, custom `weeks`, oldest-first order.
- Hook (`apps/web/src/hooks/__tests__/useMyNumbers.test.tsx`, mirrors `useTRW.test.tsx`): signed-out → null + zero queries; signed-in → `.eq("user_id", …)` on both tables + created_at order + `quizzes(subject)` embed; errors surfaced; cache stored under the user-scoped key; identity switch never serves the previous account's data.
- AuthContext test: the #421 identity-switch test extended to assert `["my-numbers", …]` entries are dropped.
- Component (`apps/web/src/components/profile/__tests__/MyNumbersSection.test.tsx`): fixture numbers render (count/avg/best/subjects/material/trend), empty state, loading + error placeholders, renders under ar and en.
- Page: the profile page test gains a slot assertion (hooks mocked; the page keeps running for real against the chain mock).
- e2e (`apps/web/e2e/profile-my-numbers.spec.ts`, both locales): anonymous /{locale}/profile → login redirect; seeded mock session (`seedAuthedSession` + the two table route mocks) → bounced by the documented spec-056 SSR wall (the middleware resolves the session server-side and rejects the mock JWT), asserted as the redirect contract with no error boundary. The authed render becomes e2e-assertable only when the local Supabase stub server lands (spec 056 §1 follow-up); the component/hook layers carry the rendering contract until then.
- Gates per commit (08-precommit): `pnpm --filter web typecheck`, `pnpm --filter web lint`, web vitest; shared vitest where shared files changed; the new e2e spec for the touched flow.

## 5. Atomic execution plan

1. `docs(spec): spec 074 - student progress numbers (spec + ledger row)` — this spec + the `docs/spec-ledger.md` row; `node scripts/check-spec-prefixes.mjs`.
2. `feat(web): student progress numbers on the profile page (code + i18n + CHANGELOG)` — §2.2 helpers, §2.3 hooks + AuthContext guard, §2.4 section + page slot, §2.5 i18n, shared exports entry + web vitest alias, CHANGELOG. Gates: web typecheck + lint + vitest, shared vitest (parity + existing suites).
3. `test(web): cover the profile progress numbers (unit + component + e2e)` — §4 tests. Gates: web typecheck + lint + full vitest, shared vitest, the new e2e spec locally (time-capped; CI otherwise). Then the full post-commit baseline: web typecheck/lint/vitest with no new failures vs the research baseline (137 files / 1431 tests, lint 0 errors / 35 pre-existing warnings ≤ 52).

Each commit runs its gates before the next.

## 6. Risks

- Identity-switch leak (the #421 class) — mitigated by the AuthContext drop plus the hook test that rerenders with a switched identity.
- N+1 lecture counts — the single `.in()` read is the designed shape; the hook layer keeps it to one `subject_lectures` call per catalog change.
- Units mismatch (§7 decision 3) — both counts ship beside the percentage so the number is never presented bare.
- A subjects fetch now runs on /profile mount (cached, level/semester-scoped) — one extra React Query read; staleTime keeps repeats free.
- Old attempts with `quiz_id` null / subject null — treated as unattributed, never crash the join (the embed returns null).

## 7. Open decisions — defaults implemented, owner-amendable

The approved brief resolves the issue's open questions with defaults; each is an owner-amendable choice recorded here:

1. **Subjects coverage.** Amended by the implementer under this section's amendable-default rule, not by an owner decision: #516 sets out two options and records no pick, so the term-scoped option below is the one implemented, and the owner can change it. The tile measures this term's coverage — the numerator counts only catalog subjects the student actually attempted ("N of M this term"), and attempted subjects outside the declared level+semester catalog stay visible as a separate hint ("K outside this term") instead of inflating the numerator. The tile also waits for the catalog read: while the catalog or academic profile is loading, or when a declared term's catalog settles empty, or when either the catalog read or the academic profile read fails, the tile shows a dash rather than 0 with every attempt pushed into the outside-this-term hint (#531 splits these states using `useSubjects`' `isError`/`error` and `useUserAcademic`'s `fetchFailed`: either failed read dashes with no hint, while a settled read for a student with no declared level or semester sees a stated "no level or semester declared yet" hint instead of a bare dash or a 0 count). Attempts with no subject stay unattributed; attempts outside the catalog still count in Exams. The original default (all distinct attempted subjects in the numerator) produced "N of M" with N > M; the alternative in #516 keeps that numerator and relabels the hint, and remains open to the owner.
2. **Week-bucket rule.** DEFAULT: rolling 7-day buckets ending at render time — `(now−(k+1)w, now−kw]`, oldest-first, four buckets, keyed on `created_at`, averages over finished attempts only. Rationale: "last four weeks" reads as a trailing window and avoids partial-current-week ambiguity. Alternative: ISO Monday-start calendar weeks with date-range labels.
3. **Material-percentage units** (the mismatch the research flagged: `user_progress.content_id` is a raw content-item id across summaries/videos/files/exams while the briefed denominator is the lecture count). DEFAULT: implement the briefed ratio — items completed ÷ lectures available — and display BOTH counts beside the percentage; the value may exceed 100% and is never presented bare. Alternative (bigger change, owner pick): map content ids → owning content tables to count distinct lectures touched (extra queries; subject attribution via the content tables' subject columns), or drop the percentage and show the two counts only.

## 8. What this spec could not verify

- No live database was queried; real row volumes per student are unmeasured (the client-side bucketing choice assumes the documented "attempts are few").
- The authed /profile render is not reachable in e2e today (spec 056 wall) — the section's rendering contract rides on the vitest layers until the local Supabase stub unlock.
- The exact production shape of `quizzes(subject)` for legacy rows (null vs missing embed) is covered by the null-safe helper tests, not against prod data.
