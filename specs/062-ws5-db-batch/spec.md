# Spec 062: WS5 database batch (perf-audit umbrella #288)

> Status: owner-directed (backlog order 2026-11-29: #288 → #286 → #277); the owner approved the prod-apply route (agent via MCP, spec-040/049 precedent) and the MASNU-X tenant mirror in the plan review. Refs #288.
> Numbering: derived from disk — `specs/` ends at `061-ws2-server-cost`; next free number = 062.
> Baseline: audit dated 2026-11-02; every item re-verified against prod (`jcufigozkhxazjbwhjjm`) and the baseline migration before authoring (2026-11-29).

## 1. Context & problem statement

The wave definition: one migration batch covering (1) missing indexes, (2) RLS initplan rewrites, (3) rate_limits single-upsert + retention. Re-verification findings:

- **Indexes (DB-1/2/3/5/6/7) — all confirmed missing on prod** (`pg_indexes`): `reviews` has only a partial `course_id` index (summary_id/quiz_id/user_id/video_id uncovered — used by `summaries_with_ratings`/`lectures_with_ratings` joins and `useReviews` fetches), `enrollments.course_id` uncovered (the unique is student-leading), `quiz_attempts` has single `user_id` only, `audit_logs` has only the pkey, `news`/`quizzes` have separate `is_active`/`status` and `created_at` indexes instead of composites.
- **DB-4 duplicates confirmed on prod**: `profiles` carries `idx_profiles_username` AND `profiles_username_idx` (both plain btree on username); `password_reset_tokens` carries `idx_password_reset_tokens_token_hash` AND the UNIQUE `ux_password_reset_tokens_token_hash` (plus the same pair on `token`); `quiz_attempts.user_id`, `quizzes.status`, `news.is_active` singles become exact prefixes of the new composites.
- **DB-8/DB-9 hygiene FKs — superseded, dropped from scope**: every FK the audit claimed missing already exists in the baseline (`quizzes_created_by_fkey`, `enrollments_course_id_fkey`, `reviews_user/video/course_id_fkey`, `videos_user_id_fkey`, `files_user_id_fkey`, `news_created_by_fkey`, `appeals_reviewed_by_fkey`, full TRW child coverage).
- **RLS-1/2/5/6 confirmed** (`pg_policies`, zero drift vs baseline): summaries OR-policies call `is_admin()` per scanned row; quizzes/quiz_attempts/enrollments/notifications/ai_chat_messages/tracked_links/trw_*/profiles evaluate bare `auth.uid()` per row; quiz_questions runs correlated EXISTS with inner per-row calls; `news_manage_admin` calls `is_admin()` bare.
- **RLS-7 duplicates confirmed**: `allow_public_select` ×2 (academic_levels, departments), `profiles_select_authenticated`/`profiles_insert_own`/"Users can update their own profile", `reviews_select_all`.
- **RLS-9 confirmed**: profiles carries two BEFORE-UPDATE triggers stamping `updated_at` (`tr_update_profiles_updated_at` + `set_profiles_updated_at`).
- **RLS-3/4 confirmed**: live `check_rate_limit` is the 3-statement (delete + select + upsert) version; `rate_limits` had no retention (only `prune-audit-logs` on cron).
- **RLS-8** excluded by the wave (out of scope).
- **MID-1** belongs to WS2 (spec 061): blocked on the ES256 key promotion, owner runbook on #288.

Row counts at authoring time are small (audit_logs 613, everything else <100) — the EXPLAIN before-plans already show the structural costs the indexes remove: `news`/`quizzes` index-scans with a residual `Filter:` per row, `quiz_attempts` and `reviews` plain Seq Scans.

## 2. Architecture & design

One migration, `supabase/migrations/20261129120000_ws5_db_batch.sql` (baseline untouched):

1. **9 new indexes** (§1): `reviews(summary_id|quiz_id|user_id|video_id)`, `enrollments(course_id)`, `quiz_attempts(user_id, created_at DESC)`, `audit_logs(user_id)`, `news(is_active, created_at DESC)`, `quizzes(status, created_at DESC)`.
2. **6 redundant-index drops**: the two strict duplicate pairs plus the three singles that are exact leading prefixes of the new composites.
3. **36 RLS policy drop+create pairs** with behavior-equivalent initplan shapes: bare `auth.uid()` → `(select auth.uid())`, admin EXISTS / `is_admin()` → `(select is_admin())`, `is_trw_member()` → `(select is_trw_member())` — all three functions verified STABLE on prod; the quiz_questions correlated EXISTS keeps its per-row quizzes-PK lookup but hoists the stable calls. Semantics note: admin `EXISTS (…admins…)` ≡ `is_admin()` by definition (baseline 1438-1447); `is_admin()` is SECURITY DEFINER so the rewrite cannot leak through admins RLS.
4. **6 duplicate-policy drops** + **1 duplicate-trigger drop** (kept the table-family `tr_update_profiles_updated_at`).
5. **`check_rate_limit` rewrite** to a single upsert with CASE-based window reset (allowed-request set identical: requests 1..p_max_requests pass; the next is refused — the stored counter may reach max+1 instead of freezing at max, harmless and bounded); **`prune_rate_limits(7)`** + nightly pg_cron `prune-rate-limits` at 03:10 UTC, mirroring the `prune_audit_logs` pattern (floor guard, REVOKE from anon/authenticated, unschedule-first idempotency).

Apply route (owner-approved): staged-apply to the **MASNU-X tenant DB first** (`rmrzedtoghygshfhxqfp` — empty, zero traffic; also the approved parity mirror), verify, then `apply_migration` on **CORE prod** and re-verify.

## 3. Non-goals

- DB-8/DB-9 FK work (superseded — already in the baseline); RLS-8; MID-1 (spec 061 / owner runbook); bare `auth.uid()` rewrites on tables outside the audit's hot list (courses, reviews, admins, analytics, appeals, exhausted_api_keys, messages/ai_summaries member checks — recorded as follow-ups on #288); any app-code changes.

## 4. Verification (done when)

- Staging apply on the tenant DB: 9/9 new indexes present, 0 dropped indexes/duplicate policies/duplicate triggers remaining, cron job present, `check_rate_limit` single-upsert shape — **done 2026-11-29**.
- Functional probe on the tenant: 11 calls at max 10 → **10 allowed / 1 denied** (allow-set semantics preserved); probe row deleted.
- RLS smoke on the tenant: all rewritten tables queryable under `role=authenticated` with synthetic claims, no errors; `is_admin()` false for a non-admin.
- CORE prod apply via `apply_migration` + the same structural/functional verification + `EXPLAIN (ANALYZE, BUFFERS)` after-plans (plan-shape deltas vs the before-plans: Filter rows gone, Seq Scans → index scans).
- CORE policy probe with real users: owner-row visibility and non-owner denial on notifications/ai_chat_messages unchanged.
- PR: CI green (the migration is repo-verified via the applied statement set; no app code changed).
