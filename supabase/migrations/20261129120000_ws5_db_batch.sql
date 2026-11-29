-- Spec 062 — WS5 database batch (perf-audit umbrella #288; findings
-- 11-db-indexes + 15-rls). Single migration per the wave definition.
--
-- Re-verified against prod (2026-11-29) before authoring: index inventory,
-- policy inventory (zero drift vs baseline on every touched table), row
-- counts, EXPLAIN (ANALYZE, BUFFERS) before-plans, function volatilities.
-- Superseded audit items dropped: DB-8/DB-9 hygiene FKs (every claimed FK
-- already exists in the baseline — quizzes_created_by_fkey,
-- enrollments_course_id_fkey, reviews_user/video/course, full TRW coverage),
-- RLS-8 (excluded by the wave).
--
-- RLS rewrites are behavior-equivalent: bare auth.uid()/is_admin() calls
-- become uncorrelated scalar subselects, which Postgres evaluates ONCE per
-- statement (InitPlan) instead of per scanned row. auth.uid(), is_admin()
-- and is_trw_member() are all STABLE (verified on prod).

-- ===== 1) Missing indexes (DB-1/2/3/5/6/7) =====

CREATE INDEX IF NOT EXISTS idx_reviews_summary_id ON public.reviews USING btree (summary_id);
CREATE INDEX IF NOT EXISTS idx_reviews_quiz_id ON public.reviews USING btree (quiz_id);
CREATE INDEX IF NOT EXISTS idx_reviews_user_id ON public.reviews USING btree (user_id);
CREATE INDEX IF NOT EXISTS idx_reviews_video_id ON public.reviews USING btree (video_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_course_id ON public.enrollments USING btree (course_id);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user_created ON public.quiz_attempts USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs USING btree (user_id);
CREATE INDEX IF NOT EXISTS idx_news_active_created ON public.news USING btree (is_active, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quizzes_status_created ON public.quizzes USING btree (status, created_at DESC);

-- ===== 2) Redundant-index drops (DB-4) =====
-- Each is a strict duplicate of another index or an exact leading-prefix of
-- a composite created above; prod-verified pairs.

DROP INDEX IF EXISTS public.idx_profiles_username;                -- duplicate of profiles_username_idx
DROP INDEX IF EXISTS public.idx_password_reset_tokens_token_hash; -- duplicate of UNIQUE ux_password_reset_tokens_token_hash
DROP INDEX IF EXISTS public.idx_password_reset_tokens_token;      -- duplicate of UNIQUE password_reset_tokens_token_key
DROP INDEX IF EXISTS public.idx_quiz_attempts_user_id;            -- exact prefix of idx_quiz_attempts_user_created
DROP INDEX IF EXISTS public.idx_quizzes_status;                   -- exact prefix of idx_quizzes_status_created
DROP INDEX IF EXISTS public.idx_news_active;                      -- exact prefix of idx_news_active_created

-- ===== 3) RLS initplan rewrites (RLS-1/2/5/6) =====

-- --- summaries (RLS-1: is_admin() per scanned row) ---
DROP POLICY IF EXISTS summaries_delete_own_or_admin ON public.summaries;
CREATE POLICY summaries_delete_own_or_admin ON public.summaries AS PERMISSIVE FOR DELETE TO authenticated
  USING (((user_id = (select auth.uid())) OR (select is_admin())));
DROP POLICY IF EXISTS summaries_select_own_or_admin ON public.summaries;
CREATE POLICY summaries_select_own_or_admin ON public.summaries AS PERMISSIVE FOR SELECT TO authenticated
  USING (((user_id = (select auth.uid())) OR (select is_admin())));
DROP POLICY IF EXISTS summaries_update_own_or_admin ON public.summaries;
CREATE POLICY summaries_update_own_or_admin ON public.summaries AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((user_id = (select auth.uid())) OR (select is_admin()))) WITH CHECK (((user_id = (select auth.uid())) OR (select is_admin())));

-- --- quizzes (RLS-2: bare auth.uid() OR EXISTS-admins per row) ---
DROP POLICY IF EXISTS "Users can delete own or admin quizzes" ON public.quizzes;
CREATE POLICY "Users can delete own or admin quizzes" ON public.quizzes AS PERMISSIVE FOR DELETE TO authenticated
  USING (((user_id = (select auth.uid())) OR (select is_admin())));
DROP POLICY IF EXISTS "Users can insert own quizzes" ON public.quizzes;
CREATE POLICY "Users can insert own quizzes" ON public.quizzes AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((user_id = (select auth.uid())));
DROP POLICY IF EXISTS "Users can update own or admin quizzes" ON public.quizzes;
CREATE POLICY "Users can update own or admin quizzes" ON public.quizzes AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((user_id = (select auth.uid())) OR (select is_admin()))) WITH CHECK (((user_id = (select auth.uid())) OR (select is_admin())));
DROP POLICY IF EXISTS "Users can view own or approved quizzes, admins see all" ON public.quizzes;
CREATE POLICY "Users can view own or approved quizzes, admins see all" ON public.quizzes AS PERMISSIVE FOR SELECT TO authenticated
  USING (((user_id = (select auth.uid())) OR (status = 'approved'::text) OR (select is_admin())));

-- --- quiz_attempts ---
DROP POLICY IF EXISTS "Admins can view all quiz attempts" ON public.quiz_attempts;
CREATE POLICY "Admins can view all quiz attempts" ON public.quiz_attempts AS PERMISSIVE FOR SELECT TO authenticated
  USING ((select is_admin()));
DROP POLICY IF EXISTS "Users can insert own attempts" ON public.quiz_attempts;
CREATE POLICY "Users can insert own attempts" ON public.quiz_attempts AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((user_id = (select auth.uid())));
DROP POLICY IF EXISTS "Users can view own attempts" ON public.quiz_attempts;
CREATE POLICY "Users can view own attempts" ON public.quiz_attempts AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_id = (select auth.uid())));

-- --- quiz_questions (RLS-6: hoist the stable calls out of the correlated
--     EXISTS; the quizzes-PK lookup per row stays) ---
DROP POLICY IF EXISTS "Users can delete questions of own or admin" ON public.quiz_questions;
CREATE POLICY "Users can delete questions of own or admin" ON public.quiz_questions AS PERMISSIVE FOR DELETE TO authenticated
  USING ((EXISTS ( SELECT 1
     FROM quizzes
    WHERE ((quizzes.id = quiz_questions.quiz_id) AND ((quizzes.user_id = (select auth.uid())) OR (select is_admin()))))));
DROP POLICY IF EXISTS "Users can insert questions to own or admin" ON public.quiz_questions;
CREATE POLICY "Users can insert questions to own or admin" ON public.quiz_questions AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
     FROM quizzes
    WHERE ((quizzes.id = quiz_questions.quiz_id) AND ((quizzes.user_id = (select auth.uid())) OR (select is_admin()))))));
DROP POLICY IF EXISTS "Users can update questions of own or admin" ON public.quiz_questions;
CREATE POLICY "Users can update questions of own or admin" ON public.quiz_questions AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
     FROM quizzes
    WHERE ((quizzes.id = quiz_questions.quiz_id) AND ((quizzes.user_id = (select auth.uid())) OR (select is_admin()))))))
  WITH CHECK ((EXISTS ( SELECT 1
     FROM quizzes
    WHERE ((quizzes.id = quiz_questions.quiz_id) AND ((quizzes.user_id = (select auth.uid())) OR (select is_admin()))))));
DROP POLICY IF EXISTS "Users can view questions of own or approved quizzes, admins see" ON public.quiz_questions;
CREATE POLICY "Users can view questions of own or approved quizzes, admins see" ON public.quiz_questions AS PERMISSIVE FOR SELECT TO anon, authenticated
  USING ((EXISTS ( SELECT 1
     FROM quizzes
    WHERE ((quizzes.id = quiz_questions.quiz_id) AND ((quizzes.status = 'approved'::text) OR (quizzes.user_id = (select auth.uid())) OR (select is_admin()))))));

-- --- notifications ---
DROP POLICY IF EXISTS "Users can update their own notifications" ON public.notifications;
CREATE POLICY "Users can update their own notifications" ON public.notifications AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((select auth.uid()) = user_id)) WITH CHECK (((select auth.uid()) = user_id));
DROP POLICY IF EXISTS "Users can view their own notifications" ON public.notifications;
CREATE POLICY "Users can view their own notifications" ON public.notifications AS PERMISSIVE FOR SELECT TO authenticated
  USING (((select auth.uid()) = user_id));
DROP POLICY IF EXISTS notifications_insert_own ON public.notifications;
CREATE POLICY notifications_insert_own ON public.notifications AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((select auth.uid()) = user_id));

-- --- ai_chat_messages ---
DROP POLICY IF EXISTS "Users can delete their own chat messages" ON public.ai_chat_messages;
CREATE POLICY "Users can delete their own chat messages" ON public.ai_chat_messages AS PERMISSIVE FOR DELETE TO authenticated
  USING ((user_id = (select auth.uid())));
DROP POLICY IF EXISTS "Users can insert their own chat messages" ON public.ai_chat_messages;
CREATE POLICY "Users can insert their own chat messages" ON public.ai_chat_messages AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((user_id = (select auth.uid())));
DROP POLICY IF EXISTS "Users can view their own chat messages" ON public.ai_chat_messages;
CREATE POLICY "Users can view their own chat messages" ON public.ai_chat_messages AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_id = (select auth.uid())));

-- --- enrollments ---
DROP POLICY IF EXISTS "Students can create enrollments" ON public.enrollments;
CREATE POLICY "Students can create enrollments" ON public.enrollments AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((select auth.uid()) = student_id) AND (status = 'pending'::text));
DROP POLICY IF EXISTS "Students can delete their own pending enrollments" ON public.enrollments;
CREATE POLICY "Students can delete their own pending enrollments" ON public.enrollments AS PERMISSIVE FOR DELETE TO authenticated
  USING (((select auth.uid()) = student_id) AND (status = 'pending'::text));
DROP POLICY IF EXISTS "Students can reapply after rejection" ON public.enrollments;
CREATE POLICY "Students can reapply after rejection" ON public.enrollments AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((select auth.uid()) = student_id) AND (status = ANY (ARRAY['rejected'::text, 'expired'::text])))
  WITH CHECK (((select auth.uid()) = student_id) AND (status = 'pending'::text));
DROP POLICY IF EXISTS "Students can view their own enrollments" ON public.enrollments;
CREATE POLICY "Students can view their own enrollments" ON public.enrollments AS PERMISSIVE FOR SELECT TO authenticated
  USING ((select auth.uid()) = student_id);
DROP POLICY IF EXISTS "Admins can delete any enrollment" ON public.enrollments;
CREATE POLICY "Admins can delete any enrollment" ON public.enrollments AS PERMISSIVE FOR DELETE TO authenticated
  USING ((select is_admin()));
DROP POLICY IF EXISTS "Admins can update any enrollment" ON public.enrollments;
CREATE POLICY "Admins can update any enrollment" ON public.enrollments AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((select is_admin())) WITH CHECK ((select is_admin()));
DROP POLICY IF EXISTS "Admins can view all enrollments" ON public.enrollments;
CREATE POLICY "Admins can view all enrollments" ON public.enrollments AS PERMISSIVE FOR SELECT TO authenticated
  USING ((select is_admin()));
DROP POLICY IF EXISTS "Instructors can approve enrollments for their courses" ON public.enrollments;
CREATE POLICY "Instructors can approve enrollments for their courses" ON public.enrollments AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
     FROM courses
    WHERE ((courses.id = enrollments.course_id) AND (courses.instructor_id = (select auth.uid()))))) AND (status = 'pending'::text))
  WITH CHECK ((EXISTS ( SELECT 1
     FROM courses
    WHERE ((courses.id = enrollments.course_id) AND (courses.instructor_id = (select auth.uid()))))) AND (status = ANY (ARRAY['active'::text, 'expired'::text, 'rejected'::text])));
DROP POLICY IF EXISTS "Instructors can delete enrollments for their courses" ON public.enrollments;
CREATE POLICY "Instructors can delete enrollments for their courses" ON public.enrollments AS PERMISSIVE FOR DELETE TO authenticated
  USING ((EXISTS ( SELECT 1
     FROM courses
    WHERE ((courses.id = enrollments.course_id) AND (courses.instructor_id = (select auth.uid()))))));
DROP POLICY IF EXISTS "Instructors can view enrollments for their courses" ON public.enrollments;
CREATE POLICY "Instructors can view enrollments for their courses" ON public.enrollments AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
     FROM courses
    WHERE ((courses.id = enrollments.course_id) AND (courses.instructor_id = (select auth.uid()))))));

-- --- news ---
DROP POLICY IF EXISTS news_manage_admin ON public.news;
CREATE POLICY news_manage_admin ON public.news AS PERMISSIVE FOR ALL TO authenticated
  USING ((select is_admin())) WITH CHECK ((select is_admin()));

-- --- tracked_links ---
DROP POLICY IF EXISTS "Users can manage their own links" ON public.tracked_links;
CREATE POLICY "Users can manage their own links" ON public.tracked_links AS PERMISSIVE FOR ALL TO public
  USING (((select auth.uid()) = created_by));

-- --- trw_* ---
DROP POLICY IF EXISTS trw_access_code_redemptions_select_own ON public.trw_access_code_redemptions;
CREATE POLICY trw_access_code_redemptions_select_own ON public.trw_access_code_redemptions AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_id = (select auth.uid())));
DROP POLICY IF EXISTS trw_membership_audit_log_select_own ON public.trw_membership_audit_log;
CREATE POLICY trw_membership_audit_log_select_own ON public.trw_membership_audit_log AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_id = (select auth.uid())));
DROP POLICY IF EXISTS trw_memberships_select_own ON public.trw_memberships;
CREATE POLICY trw_memberships_select_own ON public.trw_memberships AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_id = (select auth.uid())));
DROP POLICY IF EXISTS trw_user_progress_insert_own ON public.trw_user_progress;
CREATE POLICY trw_user_progress_insert_own ON public.trw_user_progress AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((user_id = (select auth.uid())) AND (select is_trw_member())));
DROP POLICY IF EXISTS trw_user_progress_select_own ON public.trw_user_progress;
CREATE POLICY trw_user_progress_select_own ON public.trw_user_progress AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_id = (select auth.uid())));

-- --- profiles (bare auth.uid() pair; RLS-7 duplicates dropped in §4) ---
DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
CREATE POLICY "Users can insert their own profile" ON public.profiles AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (((select auth.uid()) = id));
DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((id = (select auth.uid()))) WITH CHECK ((id = (select auth.uid())));

-- ===== 4) Duplicate-policy cleanup (RLS-7) =====
-- Each dropped policy is behaviorally covered by the kept one on the same
-- table/operation (prod-verified inventory, baseline-verified expressions).

DROP POLICY IF EXISTS allow_public_select ON public.academic_levels;    -- duplicate of academic_levels_read_all
DROP POLICY IF EXISTS allow_public_select ON public.departments;        -- duplicate of departments_read_all
DROP POLICY IF EXISTS profiles_select_authenticated ON public.profiles; -- duplicate of "Public profiles are viewable by everyone"
DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;           -- duplicate of "Users can insert their own profile"
DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles; -- duplicate of profiles_update_own
DROP POLICY IF EXISTS reviews_select_all ON public.reviews;             -- duplicate of reviews_read_all

-- ===== 5) Duplicate-trigger cleanup (RLS-9) =====
-- profiles carried two BEFORE-UPDATE triggers stamping updated_at
-- (tr_update_profiles_updated_at via update_updated_at_column and
-- set_profiles_updated_at via set_updated_at — identical bodies); keep the
-- table-family one.

DROP TRIGGER IF EXISTS set_profiles_updated_at ON public.profiles;

-- ===== 6) rate_limits: single-statement rewrite + retention (RLS-3/4) =====
-- Three statements (delete + select + upsert) become one statement whose
-- data-modifying CTEs preserve the old function's contract exactly —
-- pinned by supabase/tests/rpc-verify.sql Section 2: requests 1..max pass,
-- a blocked request does NOT increment the counter (it freezes at max), a
-- stale window resets to 1, endpoints are independent. The allow decision
-- reads the PRE-state (FOR UPDATE row lock — also closes the read-modify-
-- write race the old select/upsert pair had).

CREATE OR REPLACE FUNCTION public.check_rate_limit(p_identifier text, p_endpoint text, p_max_requests integer DEFAULT 10, p_window_minutes integer DEFAULT 1)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_window_cutoff timestamptz; v_allowed boolean;
begin
  v_window_cutoff := now() - make_interval(mins => p_window_minutes);
  with pre as (
    select request_count, window_start
      from public.rate_limits
     where identifier = p_identifier and endpoint = p_endpoint
       for update
  ),
  ins as (
    insert into public.rate_limits (identifier, endpoint, request_count, window_start, updated_at)
    select p_identifier, p_endpoint, 1, now(), now()
     where not exists (select 1 from pre)
    on conflict (identifier, endpoint) do nothing
  ),
  upd as (
    update public.rate_limits rl
       set request_count = case when pre.window_start < v_window_cutoff then 1
                                when pre.request_count >= p_max_requests then pre.request_count
                                else pre.request_count + 1 end,
           window_start = case when pre.window_start < v_window_cutoff then now()
                               else pre.window_start end,
           updated_at = now()
      from pre
     where rl.identifier = p_identifier and rl.endpoint = p_endpoint
  )
  select case
           when pre.window_start < v_window_cutoff then true
           when pre.request_count >= p_max_requests then false
           else pre.request_count + 1 <= p_max_requests
         end
    from pre
  into v_allowed;
  if v_allowed is null then
    -- no prior row: the insert above created a fresh window at count 1
    return true;
  end if;
  return v_allowed;
end;
$function$
;

-- Retention: rate_limits rows are minute-window counters; rows for abandoned
-- identifiers lingered forever. Sweep daily, 7-day retention.
CREATE OR REPLACE FUNCTION public.prune_rate_limits(p_days integer DEFAULT 7)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  deleted integer;
BEGIN
  IF p_days < 1 THEN
    RAISE EXCEPTION 'prune_rate_limits: retention below 1 day is refused';
  END IF;
  DELETE FROM public.rate_limits
  WHERE updated_at < now() - make_interval(days => p_days);
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RETURN deleted;
END $$;

REVOKE ALL ON FUNCTION public.prune_rate_limits(integer) FROM PUBLIC, anon, authenticated;

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA extensions;

SELECT cron.unschedule('prune-rate-limits')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'prune-rate-limits');

SELECT cron.schedule(
  'prune-rate-limits',
  '10 3 * * *',
  $$SELECT public.prune_rate_limits(7)$$
);
