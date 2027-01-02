-- ============================================================================
-- rls-verify.sql - MasarX RLS verification harness
-- Spec 004 / T055 (code part). See supabase/tests/README.md for usage.
-- ============================================================================
--
-- WHAT THIS VERIFIES
--   Section 1  EVERY base/partitioned table in schema `public` has Row
--              Level Security ENABLED. Generic pg_catalog sweep - no
--              hand-maintained table list - so any migration that forgets
--              RLS fails this harness. Fails loudly (RAISE EXCEPTION)
--              naming any offender; a schema with zero tables also fails.
--              A negative self-test creates a deliberately un-RLS'd table
--              inside a transaction that always ROLLBACKs and fails if the
--              sweep does not flag it.
--              1c. User-data views must be security_invoker views.
--   Section 2  Policy inventory (tablename, policyname, cmd, roles),
--              ordered - documentation output.
--   Section 3  Positive/negative behavior tests per key user-data table,
--              executed as `authenticated` / `service_role` inside
--              transactions that always ROLL BACK.
--              3.0 is the anon baseline: what a visitor with no session can
--              read, including the two sponsor tables specs 072 / 073 add.
--              Without it a policy granted TO public passes the harness
--              unnoticed.
--              3.13 sweeps SECURITY DEFINER functions in public for
--              anon-executable ones (trigger functions exempt).
--   Section 4  student_subject_overrides (#528): forced RLS, one policy per
--              operation, explicit anon revoke, unique term key, own-row
--              scope against a second account, and anonymous blackout.
--
-- WHERE THE TABLES COME FROM
--   Section 1 discovers every table dynamically from pg_catalog; nothing is
--   listed by hand. The 49+ baseline public tables (incl. quiz_attempts /
--   quiz_answers / news / appeals / the chat family / the trw family) are
--   created by the single baseline migration
--   supabase/migrations/20261031000000_baseline.sql, which consolidated the
--   retired numbered chain (archived under supabase/migrations-archive/).
--   Sections 3.4f / 3.10 additionally assert trw_access_codes and
--   quiz_attempts as baseline tables.
--
-- HOW TO RUN
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls-verify.sql
--   or paste the whole file into Supabase Dashboard -> SQL Editor.
--
--   CI (ci.yml db-verify job) runs this against a DISPOSABLE postgres:17
--   rebuilt from the full migration chain (never production). Sections 1 and
--   2 run anywhere; Section 3 additionally needs the seed rows documented in
--   supabase/tests/README.md.
--
-- PASS / FAIL
--   PASS = script completes with NOTICE lines per section and exit code 0.
--   FAIL = any RAISE EXCEPTION aborts the run (psql exits non-zero with
--          ON_ERROR_STOP=1); the message names the table and the fix.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Section 0: context + preflight
-- ----------------------------------------------------------------------------
SELECT current_database()                       AS database,
       current_user                             AS connected_as,
       current_setting('server_version')        AS postgres_version;

-- Section 3 uses SET LOCAL ROLE authenticated / service_role. That requires
-- the connected role to be a member of those roles. Managed Supabase
-- projects grant this membership to the `postgres` role; a local psql
-- superuser also satisfies it.
DO $preflight$
DECLARE
  has_authenticated boolean;
  has_service_role  boolean;
  has_anon          boolean;
BEGIN
  SELECT pg_has_role(current_user, 'authenticated', 'member'),
         pg_has_role(current_user, 'service_role', 'member'),
         pg_has_role(current_user, 'anon', 'member')
    INTO has_authenticated, has_service_role, has_anon;

  IF NOT has_authenticated THEN
    RAISE EXCEPTION
      'RLS VERIFY FAILED: role % cannot SET ROLE authenticated. Run as the Supabase postgres role or a superuser (see supabase/tests/README.md).',
      current_user;
  END IF;

  IF NOT has_anon THEN
    RAISE EXCEPTION
      'RLS VERIFY FAILED: role % cannot SET ROLE anon, so the Section 3.0 anon baseline cannot run. Run as the Supabase postgres role or a superuser (see supabase/tests/README.md).',
      current_user;
  END IF;

  IF NOT has_service_role THEN
    RAISE NOTICE
      'PREFLIGHT WARNING: role % cannot SET ROLE service_role; block 3.8b will fail. Managed Supabase projects grant this to the postgres role.',
      current_user;
  ELSE
    RAISE NOTICE 'PREFLIGHT PASS: % can assume anon, authenticated and service_role', current_user;
  END IF;
END
$preflight$;

-- ----------------------------------------------------------------------------
-- Section 1: generic sweep - EVERY base/partitioned table in schema public
-- must have row level security enabled. No hand-maintained list: tables are
-- discovered from pg_catalog, the count itself is asserted (a schema with
-- zero tables would make the sweep verify nothing), and offenders are named
-- in the exception.
-- ----------------------------------------------------------------------------
DO $rls_all_tables$
DECLARE
  total     int;
  offenders text := '';
  t         record;
BEGIN
  SELECT count(*)
    INTO total
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public'
     AND c.relkind IN ('r', 'p')   -- ordinary + partitioned tables
     AND c.relisshared = false;

  IF total = 0 THEN
    RAISE EXCEPTION 'RLS VERIFY FAILED: no base tables found in schema public (the sweep would verify nothing)';
  END IF;

  FOR t IN
    SELECT c.relname
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind IN ('r', 'p')
       AND c.relisshared = false
       AND c.relrowsecurity = false
  LOOP
    offenders := offenders || t.relname || ' ';
  END LOOP;

  IF offenders <> '' THEN
    RAISE EXCEPTION
      'RLS VERIFY FAILED: public tables created without RLS (fix the migration that added them): %',
      offenders;
  END IF;

  RAISE NOTICE 'SECTION 1 PASS: all % public tables verified with RLS enabled', total;
END
$rls_all_tables$;

-- ----------------------------------------------------------------------------
-- Section 1 negative self-test: the sweep must actually catch a public
-- table without RLS. A deliberately un-RLS'd table is created inside a
-- transaction that always ROLLBACKs; if the sweep does NOT flag it, the
-- harness itself is broken and the run fails loudly.
-- ----------------------------------------------------------------------------
BEGIN;
CREATE TABLE public.rls_verify_selftest_no_rls (id integer);
DO $rls_negative$
DECLARE
  offenders text := '';
  t         record;
BEGIN
  FOR t IN
    SELECT c.relname
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind IN ('r', 'p')
       AND c.relisshared = false
       AND c.relrowsecurity = false
  LOOP
    offenders := offenders || t.relname || ' ';
  END LOOP;

  IF offenders NOT LIKE '%rls_verify_selftest_no_rls%' THEN
    RAISE EXCEPTION
      'RLS VERIFY FAILED (negative self-test): the RLS sweep did not flag the deliberately un-RLS''d table rls_verify_selftest_no_rls (offenders: "%") - the assertion is broken',
      offenders;
  END IF;

  RAISE NOTICE 'SECTION 1-negative PASS: the sweep flags a public table without RLS as expected';
END
$rls_negative$;
ROLLBACK;

-- ----------------------------------------------------------------------------
-- Section 1c: user-data views must be security_invoker (the baseline
-- declares review_details and lectures_with_ratings WITH (security_invoker)).
-- An owner-rights view would silently bypass the base tables RLS.
-- ----------------------------------------------------------------------------
DO $view_invoker$
DECLARE
  expected   text[] := ARRAY['review_details', 'lectures_with_ratings'];
  t          text;
  v          record;
  missing    text := '';
  no_invoker text := '';
BEGIN
  FOREACH t IN ARRAY expected LOOP
    SELECT c.relname, c.reloptions
      INTO v
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relname = t
       AND c.relkind = 'v';

    IF NOT FOUND THEN
      missing := missing || t || ' ';
    ELSIF coalesce(array_to_string(v.reloptions, ','), '') NOT LIKE '%security_invoker%' THEN
      no_invoker := no_invoker || t || ' ';
    END IF;
  END LOOP;

  IF missing <> '' THEN
    RAISE EXCEPTION 'RLS VERIFY FAILED: expected security_invoker views missing from schema public: %', missing;
  END IF;

  IF no_invoker <> '' THEN
    RAISE EXCEPTION 'RLS VERIFY FAILED: views without security_invoker (can bypass base-table RLS): %', no_invoker;
  END IF;

  RAISE NOTICE 'SECTION 1c PASS: user-data views use security_invoker';
END
$view_invoker$;

-- ----------------------------------------------------------------------------
-- Section 2: policy inventory (documentation output, ordered)
-- ----------------------------------------------------------------------------
SELECT tablename, policyname, cmd, roles
  FROM pg_catalog.pg_policies
 WHERE schemaname = 'public'
 ORDER BY tablename, cmd, policyname;

-- ----------------------------------------------------------------------------
-- Section 3: behavior tests (run as authenticated / service_role).
--
-- Conventions used by every block:
--   * Each block runs inside BEGIN ... ROLLBACK; nothing persists.
--   * set_config('request.jwt.claims', ...) is transaction-local; Supabase
--     auth.uid() / auth.role() read exactly this setting.
--   * Positive test = query runs without permission error.
--   * Negative test = write that MUST be rejected; if it succeeds, RLS is
--     broken and we RAISE EXCEPTION. RLS is checked before foreign keys on
--     INSERT, so a passing seed (see README) makes the verdicts exact.
--   * TODO(LIVE-JWT) marks spots where a real signed JWT (or a seeded
--     fixture) is needed; CI supplies these on the disposable branch DB.
-- ----------------------------------------------------------------------------
-- Section 3.0: anon baseline (no session)
--
-- Every other block in Section 3 runs as `authenticated` or `service_role`, so
-- until now no assertion could be written against a visitor with no session.
-- That is the audience on the whole public surface, and a policy accidentally
-- granted TO public would pass the harness unnoticed.
--
-- Each table gets a pair of rows before the role switch: one that anon MUST see
-- and one it MUST NOT. Counting zero rows of an empty table proves nothing, so
-- the visible half is what makes the negative half meaningful.
--
--   3.0a summaries: anon sees the approved seed row, not the pending one.
--   3.0b news: anon sees the active seed row, not the inactive one.
--   3.0c admins: a table with RLS on and no anon policy returns zero rows, so
--        the table-level GRANT to anon alone exposes nothing. A row is seeded
--        from auth.users when the table is empty; if there is no auth user to
--        borrow, the block says so instead of passing quietly.
--   3.0d sponsor_placements (spec 072) and sponsor_slots (spec 073): asserted
--        only when the tables exist, so the harness runs before and after those
--        migrations. Placements are public by design (anon sees live rows
--        only); the slot inventory is admin-only (anon sees nothing).
--
-- Everything is inside BEGIN ... ROLLBACK: the seeds never persist.
-- ----------------------------------------------------------------------------
BEGIN;
  INSERT INTO public.summaries (title, subject, year, department, content, status)
  VALUES ('rls-verify anon visible',   'rls-verify', '2026', 'rls-verify', 'seed', 'approved'),
         ('rls-verify anon forbidden', 'rls-verify', '2026', 'rls-verify', 'seed', 'pending');

  INSERT INTO public.news (title, content, is_active)
  VALUES ('rls-verify anon visible',   'seed', true),
         ('rls-verify anon forbidden', 'seed', false);

  DO $t30seed$
  DECLARE
    admin_rows int;
    uid        uuid;
  BEGIN
    SELECT count(*) INTO admin_rows FROM public.admins;
    IF admin_rows > 0 THEN
      RAISE NOTICE '3.0c seed: public.admins already has % row(s)', admin_rows;
    ELSE
      SELECT id INTO uid FROM auth.users LIMIT 1;
      IF uid IS NULL THEN
        RAISE NOTICE '3.0c seed SKIP: public.admins is empty and there is no auth user to seed one, so 3.0c cannot be proven on this database';
      ELSE
        INSERT INTO public.admins (user_id, role) VALUES (uid, 'admin');
        RAISE NOTICE '3.0c seed: inserted one admins row from an existing auth user';
      END IF;
    END IF;
  END
  $t30seed$;

  SET LOCAL ROLE anon;
  SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);

  DO $t30$
  DECLARE
    seen_approved  int;
    seen_pending   int;
    seen_active    int;
    seen_inactive  int;
    visible_admins int;
  BEGIN
    SELECT count(*) INTO seen_approved  FROM public.summaries WHERE title = 'rls-verify anon visible';
    SELECT count(*) INTO seen_pending   FROM public.summaries WHERE title = 'rls-verify anon forbidden';
    IF seen_approved <> 1 THEN
      RAISE EXCEPTION '3.0a FAIL: anon cannot see the approved seed row (% of 1), so this assertion would pass on an empty table', seen_approved;
    END IF;
    IF seen_pending <> 0 THEN
      RAISE EXCEPTION '3.0a FAIL: anon can see % pending summary row(s)', seen_pending;
    END IF;
    RAISE NOTICE '3.0a summaries PASS: anon sees the approved row and not the pending one';

    SELECT count(*) INTO seen_active   FROM public.news WHERE title = 'rls-verify anon visible';
    SELECT count(*) INTO seen_inactive FROM public.news WHERE title = 'rls-verify anon forbidden';
    IF seen_active <> 1 THEN
      RAISE EXCEPTION '3.0b FAIL: anon cannot see the active seed row (% of 1), so this assertion would pass on an empty table', seen_active;
    END IF;
    IF seen_inactive <> 0 THEN
      RAISE EXCEPTION '3.0b FAIL: anon can see % inactive news row(s)', seen_inactive;
    END IF;
    RAISE NOTICE '3.0b news PASS: anon sees the active row and not the inactive one';

    SELECT count(*) INTO visible_admins FROM public.admins;
    IF visible_admins > 0 THEN
      RAISE EXCEPTION '3.0c FAIL: anon can read % row(s) of public.admins, which has no anon policy', visible_admins;
    END IF;
    RAISE NOTICE '3.0c admins PASS: anon reads nothing from a table with no anon policy';
  END
  $t30$;

  DO $t30d$
  DECLARE
    hidden int;
  BEGIN
    IF to_regclass('public.sponsor_placements') IS NOT NULL THEN
      EXECUTE 'SELECT count(*) FROM public.sponsor_placements
                WHERE NOT (is_active AND now() >= starts_at AND now() < ends_at)'
        INTO hidden;
      IF hidden > 0 THEN
        RAISE EXCEPTION '3.0d FAIL: anon can see % sponsor placement row(s) outside the live window', hidden;
      END IF;
      RAISE NOTICE '3.0d sponsor_placements PASS: anon sees live rows only';
    ELSE
      RAISE NOTICE '3.0d sponsor_placements SKIP: table not in this schema yet (spec 072)';
    END IF;

    IF to_regclass('public.sponsor_slots') IS NOT NULL THEN
      EXECUTE 'SELECT count(*) FROM public.sponsor_slots' INTO hidden;
      IF hidden > 0 THEN
        RAISE EXCEPTION '3.0d FAIL: anon can see % sponsor slot row(s); the inventory is admin-only', hidden;
      END IF;
      RAISE NOTICE '3.0d sponsor_slots PASS: anon sees nothing';
    ELSE
      RAISE NOTICE '3.0d sponsor_slots SKIP: table not in this schema yet (spec 073)';
    END IF;
  END
  $t30d$;

ROLLBACK;

-- ----------------------------------------------------------------------------
BEGIN;
  SET LOCAL ROLE authenticated;
  SELECT set_config(
    'request.jwt.claims',
    '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}',
    true
  );

  -- 3.1 profiles ------------------------------------------------------------
  -- profiles are public-read BY DESIGN ("Public profiles are viewable by
  -- everyone"), so only writes are scoped: insert own id only.
  DO $t31a$
  DECLARE
    n int;
  BEGIN
    SELECT count(*) INTO n FROM public.profiles
     WHERE id = '00000000-0000-0000-0000-0000000000a1';

    IF n = 0 THEN
      INSERT INTO public.profiles (id, full_name)
      VALUES ('00000000-0000-0000-0000-0000000000a1', 'RLS harness user A');
      RAISE NOTICE '3.1 profiles PASS: own-profile insert allowed';
    ELSE
      RAISE NOTICE '3.1 profiles PASS: own profile row visible (seeded; insert skipped)';
    END IF;
  END
  $t31a$;

  DO $t31b$
  BEGIN
    BEGIN
      INSERT INTO public.profiles (id, full_name)
      VALUES ('00000000-0000-0000-0000-0000000000a2', 'RLS harness intruder');
      RAISE EXCEPTION 'RLS VERIFY FAILED: profiles allowed inserting another user id (insert policy missing or broken)';
    EXCEPTION
      WHEN insufficient_privilege THEN
        RAISE NOTICE '3.1 profiles PASS: cross-user insert rejected as expected';
      WHEN unique_violation THEN
        RAISE EXCEPTION 'RLS VERIFY FAILED: profiles insert for another user passed RLS (hit unique violation)';
      WHEN foreign_key_violation THEN
        RAISE EXCEPTION 'RLS VERIFY INCONCLUSIVE: user B missing from auth.users - apply the seed in supabase/tests/README.md and re-run';
    END;
  END
  $t31b$;

  -- 3.2 summaries -----------------------------------------------------------
  -- Public read (USING true), admin-managed writes: non-admin INSERT must fail.
  DO $t32a$
  DECLARE
    n int;
  BEGIN
    SELECT count(*) INTO n FROM public.summaries;
    RAISE NOTICE '3.2 summaries PASS: public read allowed (visible rows: %)', n;
  END
  $t32a$;

  -- 3.2b summaries — crowdsourced writes (summaries_insert_authenticated):
  -- an authenticated user CAN insert their OWN summary; the WITH CHECK
  -- (auth.uid() = user_id) must reject inserting under another user's id.
  -- Required NOT NULL columns (prod shape): subject, year, department, content.
  DO $t32b$
  BEGIN
    INSERT INTO public.summaries (title, subject, year, department, content, user_id)
    VALUES ('rls-harness', 'rls-harness-subject', '1', 'rls-harness-department',
            'rls-harness-content', '00000000-0000-0000-0000-0000000000a1');
    RAISE NOTICE '3.2 summaries PASS: own-summary insert allowed (crowdsourced writes)';
  EXCEPTION
    WHEN foreign_key_violation THEN
      RAISE EXCEPTION 'RLS VERIFY INCONCLUSIVE: user A missing from auth.users - apply the seed in supabase/tests/README.md and re-run';
  END
  $t32b$;

  DO $t32c$
  BEGIN
    BEGIN
      INSERT INTO public.summaries (title, subject, year, department, content, user_id)
      VALUES ('rls-harness-intruder', 'rls-harness-subject', '1', 'rls-harness-department',
              'rls-harness-content', '00000000-0000-0000-0000-0000000000a2');
      RAISE EXCEPTION 'RLS VERIFY FAILED: summaries allowed inserting under another user id';
    EXCEPTION
      WHEN insufficient_privilege THEN
        RAISE NOTICE '3.2 summaries PASS: cross-user insert rejected as expected';
    END;
  END
  $t32c$;

  -- 3.3 quizzes — crowdsourced writes ("Users can insert own quizzes"): own
  -- insert allowed (user_id defaults to auth.uid()), cross-user insert
  -- rejected by the WITH CHECK.
  DO $t33a$
  DECLARE
    n int;
  BEGIN
    SELECT count(*) INTO n FROM public.quizzes;
    RAISE NOTICE '3.3 quizzes PASS: public read allowed (visible rows: %)', n;
  END
  $t33a$;

  DO $t33b$
  BEGIN
    INSERT INTO public.quizzes (title) VALUES ('rls-harness-own');
    RAISE NOTICE '3.3 quizzes PASS: own-quiz insert allowed (crowdsourced writes)';
  END
  $t33b$;

  DO $t33c$
  BEGIN
    BEGIN
      INSERT INTO public.quizzes (title, user_id)
      VALUES ('rls-harness-intruder', '00000000-0000-0000-0000-0000000000a2');
      RAISE EXCEPTION 'RLS VERIFY FAILED: quizzes allowed inserting under another user id';
    EXCEPTION
      WHEN insufficient_privilege THEN
        RAISE NOTICE '3.3 quizzes PASS: cross-user insert rejected as expected';
    END;
  END
  $t33c$;

  -- TODO(LIVE-JWT): admin write paths. Seed an admins row for user A, then
  -- re-run with A authenticated: INSERT/UPDATE/DELETE on courses, quizzes,
  -- summaries, subject_lectures must then succeed. Requires a real signed-in
  -- admin (or a branch DB with the admins fixture); CI supplies it.

  -- 3.4 enrollments ---------------------------------------------------------
  -- Students see ONLY their own rows; they self-apply with status='pending'
  -- ("Students can create enrollments") and can re-apply after rejection
  -- ("Students can reapply after rejection"); activation is
  -- instructor/admin-only.
  DO $t34a$
  DECLARE
    own int;
    other int;
  BEGIN
    SELECT count(*) INTO own
      FROM public.enrollments
     WHERE student_id = '00000000-0000-0000-0000-0000000000a1';

    SELECT count(*) INTO other
      FROM public.enrollments
     WHERE student_id <> '00000000-0000-0000-0000-0000000000a1';

    IF other <> 0 THEN
      RAISE EXCEPTION 'RLS VERIFY FAILED: enrollments exposed % rows of other students', other;
    END IF;
    RAISE NOTICE '3.4 enrollments PASS: own rows visible (%), other students rows invisible', own;
  END
  $t34a$;

  -- 3.4b enrollments: students CAN self-apply with status='pending'
  -- (baseline policy "Students can create enrollments"). Clear any residue,
  -- insert, expect success.
  DO $t34b$
  BEGIN
    DELETE FROM public.enrollments
     WHERE student_id = '00000000-0000-0000-0000-0000000000a1'
       AND course_id = '00000000-0000-0000-0000-0000000000c1';
    INSERT INTO public.enrollments (student_id, course_id, status)
    VALUES ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', 'pending');
    RAISE NOTICE '3.4b enrollments PASS: student self-enrollment (pending) allowed';
  EXCEPTION
    WHEN foreign_key_violation THEN
      RAISE EXCEPTION 'RLS VERIFY INCONCLUSIVE: seed incomplete (user A or course c1 missing) - see supabase/tests/README.md';
    WHEN insufficient_privilege THEN
      RAISE EXCEPTION 'RLS VERIFY FAILED: student self-enrollment (pending) rejected - INSERT policy missing';
    WHEN unique_violation THEN
      RAISE EXCEPTION 'RLS VERIFY INCONCLUSIVE: a non-pending (a1, c1) enrollment row already exists and could not be deleted - check the seed';
  END
  $t34b$;

  -- 3.4c students must not self-activate: status='active' is
  -- instructor-only. RLS WITH CHECK fires before constraints, so this must
  -- be a privilege rejection even though (a1, c1) is already taken by 3.4b.
  DO $t34c$
  BEGIN
    INSERT INTO public.enrollments (student_id, course_id, status)
    VALUES ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', 'active');
    RAISE EXCEPTION 'RLS VERIFY FAILED: enrollments allowed a student INSERT with status=active';
  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE '3.4c enrollments PASS: student insert (active) rejected as expected';
  END
  $t34c$;

  -- 3.4d reapply path (baseline policy "Students can reapply after
  -- rejection"): a student may revive their own rejected application back to
  -- 'pending', but nothing else. Seed the rejected state as service_role,
  -- then re-apply as the student.
  SET LOCAL ROLE service_role;
  UPDATE public.enrollments
     SET status = 'rejected'
   WHERE student_id = '00000000-0000-0000-0000-0000000000a1'
     AND course_id = '00000000-0000-0000-0000-0000000000c1';
  SET LOCAL ROLE authenticated;
  SELECT set_config(
    'request.jwt.claims',
    '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}',
    true
  );

  DO $t34d$
  DECLARE
    n int;
  BEGIN
    UPDATE public.enrollments
       SET status = 'pending'
     WHERE student_id = '00000000-0000-0000-0000-0000000000a1'
       AND course_id = '00000000-0000-0000-0000-0000000000c1';
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n <> 1 THEN
      RAISE EXCEPTION 'RLS VERIFY FAILED: student reapply (rejected -> pending) did not update the row';
    END IF;
    RAISE NOTICE '3.4d enrollments PASS: student reapply (rejected -> pending) allowed';
  END
  $t34d$;

  -- 3.4e show_extra_assets guard (baseline trigger
  -- trg_guard_extra_assets_entitlement): a never-entitled user
  -- cannot self-grant through PostgREST any more; the guard trigger must
  -- reject the write even though the UPDATE policy (auth.uid() = id) allows
  -- the row.
  DO $t34e$
  BEGIN
    UPDATE public.profiles
       SET show_extra_assets = true
     WHERE id = '00000000-0000-0000-0000-0000000000a1';
    RAISE EXCEPTION 'RLS VERIFY FAILED: profiles allowed a never-entitled user to self-grant show_extra_assets';
  EXCEPTION
    WHEN raise_exception THEN
      RAISE NOTICE '3.4e profiles PASS: show_extra_assets self-grant rejected by the guard trigger';
  END
  $t34e$;

  -- 3.4f access codes must not be enumerable by authenticated users
  -- (the baseline defines trw_access_codes with RLS enabled and no
  -- authenticated SELECT policy - deny-by-default).
  DO $t34f$
  DECLARE
    v_count int;
  BEGIN
    IF to_regclass('public.trw_access_codes') IS NULL THEN
      RAISE EXCEPTION 'RLS VERIFY FAILED: trw_access_codes missing (baseline table)';
    END IF;
    SELECT count(*) INTO v_count FROM public.trw_access_codes;
    IF v_count <> 0 THEN
      RAISE EXCEPTION 'RLS VERIFY FAILED: trw_access_codes enumerable by authenticated (%)', v_count;
    END IF;
    RAISE NOTICE '3.4f trw_access_codes PASS: not enumerable by authenticated';
  END
  $t34f$;

  -- 3.5 reviews -------------------------------------------------------------
  -- Writers may only author rows for themselves (WITH CHECK auth.uid() =
  -- user_id) and only against quiz/summary/video targets. The negative test
  -- below uses NULL FKs, so it needs no content seed: RLS WITH CHECK fires
  -- before any FK constraint.
  DO $t35b$
  BEGIN
    BEGIN
      INSERT INTO public.reviews (rating, content, user_id)
      VALUES (5, 'rls-harness', '00000000-0000-0000-0000-0000000000a2');
      RAISE EXCEPTION 'RLS VERIFY FAILED: reviews allowed inserting with another user id (WITH CHECK broken)';
    EXCEPTION
      WHEN insufficient_privilege THEN
        RAISE NOTICE '3.5 reviews PASS: insert-as-other-user rejected as expected';
    END;
  END
  $t35b$;

  -- TODO(LIVE-SEED) positive: as user A, insert a review on a seeded quiz
  -- (user_id = A, quiz_id = seeded quiz). CI supplies the fixture on the
  -- branch DB; the expected result is success and a visible own row.

  -- 3.6 notifications -------------------------------------------------------
  -- Users see and update ONLY their own rows; no user insert policy exists.
  DO $t36a$
  DECLARE
    other int;
  BEGIN
    SELECT count(*) INTO other
      FROM public.notifications
     WHERE user_id <> '00000000-0000-0000-0000-0000000000a1';

    IF other <> 0 THEN
      RAISE EXCEPTION 'RLS VERIFY FAILED: notifications exposed % rows of other users', other;
    END IF;
    RAISE NOTICE '3.6 notifications PASS: other users rows invisible';
  END
  $t36a$;

  -- 3.6b notifications — notifications_insert_own exists on the live schema:
  -- an authenticated user CAN insert their OWN notification row; the WITH
  -- CHECK (auth.uid() = user_id) must reject inserting for another user.
  DO $t36b$
  BEGIN
    INSERT INTO public.notifications (user_id, title, message, type)
    VALUES ('00000000-0000-0000-0000-0000000000a1', 'rls-harness', 'x', 'system');
    RAISE NOTICE '3.6 notifications PASS: own-notification insert allowed (notifications_insert_own)';
  EXCEPTION
    WHEN foreign_key_violation THEN
      RAISE EXCEPTION 'RLS VERIFY INCONCLUSIVE: user A missing from auth.users - apply the seed in supabase/tests/README.md and re-run';
  END
  $t36b$;

  DO $t36c$
  BEGIN
    BEGIN
      INSERT INTO public.notifications (user_id, title, message, type)
      VALUES ('00000000-0000-0000-0000-0000000000a2', 'rls-harness', 'x', 'system');
      RAISE EXCEPTION 'RLS VERIFY FAILED: notifications allowed inserting for another user id';
    EXCEPTION
      WHEN insufficient_privilege THEN
        RAISE NOTICE '3.6 notifications PASS: cross-user insert rejected as expected';
    END;
  END
  $t36c$;

  -- 3.7 admins --------------------------------------------------------------
  -- The admins table is admin-only read. User A is not an admin here.
  DO $t37$
  DECLARE
    n int;
  BEGIN
    SELECT count(*) INTO n FROM public.admins;
    IF n <> 0 THEN
      RAISE EXCEPTION 'RLS VERIFY FAILED: non-admin authenticated user can read the admins table (% rows)', n;
    END IF;
    RAISE NOTICE '3.7 admins PASS: admins table invisible to non-admin';
  END
  $t37$;

  -- 3.8 password_reset_tokens ----------------------------------------------
  -- 3.8a: total blackout for authenticated users.
  DO $t38a$
  DECLARE
    n int;
  BEGIN
    SELECT count(*) INTO n FROM public.password_reset_tokens;
    IF n <> 0 THEN
      RAISE EXCEPTION 'RLS VERIFY FAILED: authenticated user can read password_reset_tokens (% rows)', n;
    END IF;
    RAISE NOTICE '3.8a password_reset_tokens PASS: invisible to authenticated';
  END
  $t38a$;
ROLLBACK;

BEGIN;
  SET LOCAL ROLE service_role;
  SELECT set_config('request.jwt.claims', '{"role": "service_role"}', true);

  -- 3.8b: service_role CAN read (its policies key off auth.role()).
  DO $t38b$
  DECLARE
    n int;
  BEGIN
    SELECT count(*) INTO n FROM public.password_reset_tokens;
    RAISE NOTICE '3.8b password_reset_tokens PASS: service_role read allowed (rows: %)', n;
  END
  $t38b$;
ROLLBACK;

BEGIN;
  SET LOCAL ROLE authenticated;
  SELECT set_config(
    'request.jwt.claims',
    '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}',
    true
  );

  -- 3.9 audit_logs / system_logs / rate_limits ------------------------------
  -- Admin-only read (audit/system) and deny-all (rate_limits has RLS but
  -- zero policies): an authenticated user must see nothing.
  DO $t39$
  DECLARE
    n int;
  BEGIN
    SELECT count(*) INTO n FROM public.audit_logs;
    IF n <> 0 THEN
      RAISE EXCEPTION 'RLS VERIFY FAILED: audit_logs visible to non-admin (% rows)', n;
    END IF;

    SELECT count(*) INTO n FROM public.system_logs;
    IF n <> 0 THEN
      RAISE EXCEPTION 'RLS VERIFY FAILED: system_logs visible to non-admin (% rows)', n;
    END IF;

    -- rate_limits is deny-all: authenticated holds NO table grant, so the
    -- denial itself (insufficient_privilege) is the passing posture — both
    -- "an error" and "zero rows" mean the caller sees nothing.
    BEGIN
      SELECT count(*) INTO n FROM public.rate_limits;
      IF n <> 0 THEN
        RAISE EXCEPTION 'RLS VERIFY FAILED: rate_limits visible to authenticated (% rows) - deny-all broken', n;
      END IF;
      RAISE NOTICE '3.9 PASS: rate_limits returns zero rows for authenticated';
    EXCEPTION
      WHEN insufficient_privilege THEN
        RAISE NOTICE '3.9 PASS: rate_limits denied to authenticated (no grant - deny-all)';
    END;

    RAISE NOTICE '3.9 PASS: audit_logs, system_logs, rate_limits all invisible to authenticated';
  END
  $t39$;

  -- 3.10 quiz_attempts (baseline table) --------------------------------------
  -- quiz_attempts is created by the baseline migration. Verify RLS and the
  -- owner-scoped read posture.
  DO $t310$
  DECLARE
    tbl oid;
    n   int;
  BEGIN
    tbl := to_regclass('public.quiz_attempts');
    IF tbl IS NULL THEN
      RAISE EXCEPTION 'RLS VERIFY FAILED: quiz_attempts missing (baseline table)';
    END IF;

    IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = tbl) THEN
      RAISE EXCEPTION 'RLS VERIFY FAILED: quiz_attempts exists without RLS';
    END IF;

    EXECUTE 'SELECT count(*) FROM public.quiz_attempts WHERE user_id IS NULL OR user_id <> $1'
       INTO n
      USING '00000000-0000-0000-0000-0000000000a1'::uuid;

    IF n <> 0 THEN
      RAISE EXCEPTION 'RLS VERIFY FAILED: quiz_attempts exposed % rows not owned by the caller', n;
    END IF;

    RAISE NOTICE '3.10 quiz_attempts PASS: RLS enabled and rows owner-scoped';
  END
  $t310$;

  -- 3.11 quiz server-grading (CONDITIONAL / spec 030) -----------------------
  -- finish_quiz_attempt must exist with the canonical ACL posture (anon
  -- revoked, authenticated granted) and the score-guard trigger must be
  -- attached. Behavioral grading checks need seeded questions/answers and
  -- are covered by the app-level suites, not this file.
  DO $t311$
  DECLARE
    v_rpc       boolean;
    v_anon_exec boolean;
    v_trigger   int;
  BEGIN
    SELECT EXISTS (
      SELECT 1 FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname = 'finish_quiz_attempt'
    ) INTO v_rpc;
    IF NOT v_rpc THEN
      RAISE NOTICE '3.11 finish_quiz_attempt SKIP: RPC not present (pre-spec-030 environment)';
      RETURN;
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public'
         AND p.proname = 'finish_quiz_attempt'
         AND has_function_privilege('anon', p.oid, 'EXECUTE')
    ) INTO v_anon_exec;
    IF v_anon_exec THEN
      RAISE EXCEPTION 'RLS VERIFY FAILED: finish_quiz_attempt executable by anon (REVOKE missing)';
    END IF;

    SELECT count(*) INTO v_trigger
      FROM pg_trigger
     WHERE tgrelid = to_regclass('public.quiz_attempts')
       AND tgname = 'trg_guard_quiz_attempt_score'
       AND NOT tgisinternal;
    IF v_trigger = 0 THEN
      RAISE EXCEPTION 'RLS VERIFY FAILED: trg_guard_quiz_attempt_score missing (clients could write grading columns directly)';
    END IF;

    RAISE NOTICE '3.11 PASS: finish_quiz_attempt anon-revoked and quiz_attempts score-guard attached';
  END
  $t311$;

  -- 3.12 conversations + ai_chat_messages linkage (spec 049) ----------------
  -- Owner-only conversation CRUD; a message can only attach to a
  -- conversation its owner owns (composite ownership FK
  -- (conversation_id, user_id) -> conversations (id, user_id) ON DELETE
  -- CASCADE, 20261114132536_zane_conversations_ownership_fk.sql).
  -- NOTE: the chain defines NO table grants on conversations (a real
  -- Supabase project covers them with platform-level default privileges,
  -- which migrations cannot assume). The blocks below detect the grant
  -- posture via has_table_privilege() and assert the RLS path when granted
  -- or the deny path (session superuser CRUD) on a vanilla replay.
  DO $t312a$
  DECLARE
    v_cid   uuid;
    v_rows  int;
    v_grant boolean;
  BEGIN
    SELECT has_table_privilege('authenticated', 'public.conversations', 'INSERT')
      INTO v_grant;

    IF v_grant THEN
      INSERT INTO public.conversations (user_id, mode, title)
      VALUES ('00000000-0000-0000-0000-0000000000a1', 'cs_assistant', 'RLS harness conversation')
      RETURNING id INTO v_cid;
      RAISE NOTICE '3.12 conversations: authenticated grant present - full CRUD path';
    ELSE
      RAISE NOTICE '3.12 conversations: no authenticated grant in the chain - CRUD via the session superuser';
      SET LOCAL ROLE postgres;  -- back to the session role: bypasses RLS and grants
      INSERT INTO public.conversations (user_id, mode, title)
      VALUES ('00000000-0000-0000-0000-0000000000a1', 'cs_assistant', 'RLS harness conversation')
      RETURNING id INTO v_cid;
      SET LOCAL ROLE authenticated;
      PERFORM set_config(
        'request.jwt.claims',
        '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}',
        true
      );
    END IF;

    INSERT INTO public.ai_chat_messages (user_id, role, content, mode, conversation_id)
    VALUES ('00000000-0000-0000-0000-0000000000a1', 'user', 'RLS harness message', 'cs_assistant', v_cid);

    SELECT count(*) INTO v_rows FROM public.ai_chat_messages WHERE conversation_id = v_cid;
    IF v_rows = 0 THEN
      RAISE EXCEPTION 'RLS VERIFY FAILED: conversations own message not visible after insert';
    END IF;

    IF v_grant THEN
      UPDATE public.conversations SET title = 'RLS harness renamed' WHERE id = v_cid;
      IF (SELECT count(*) FROM public.conversations WHERE id = v_cid AND title = 'RLS harness renamed') <> 1 THEN
        RAISE EXCEPTION 'RLS VERIFY FAILED: conversations own update rejected';
      END IF;

      DELETE FROM public.conversations WHERE id = v_cid;
      SELECT count(*) INTO v_rows FROM public.ai_chat_messages WHERE conversation_id = v_cid;
      IF v_rows <> 0 THEN
        RAISE EXCEPTION 'RLS VERIFY FAILED: conversation delete did not cascade its messages';
      END IF;

      RAISE NOTICE '3.12 conversations PASS: own insert/message-attach/update/delete + FK cascade';
    ELSE
      RAISE NOTICE '3.12 conversations PASS: own message insert + visibility via ai_chat_messages (conversation-CRUD denial asserted in 3.12b)';
    END IF;
  END
  $t312a$;

  DO $t312b$
  DECLARE
    v_bconv uuid;
    v_rows  int;
    v_grant boolean;
  BEGIN
    SELECT has_table_privilege('authenticated', 'public.conversations', 'INSERT')
      INTO v_grant;

    -- seed user B's conversation with a role that can write it, so the
    -- attach test below proves the ownership binding (not merely a missing
    -- parent row)
    SET LOCAL ROLE postgres;
    BEGIN
      INSERT INTO public.conversations (user_id, mode, title)
      VALUES ('00000000-0000-0000-0000-0000000000a2', 'cs_assistant', 'B conversation')
      RETURNING id INTO v_bconv;
    EXCEPTION
      WHEN foreign_key_violation THEN
        RAISE NOTICE '3.12 conversations SKIP: user a2 missing from auth.users (seed supabase/tests/README.md)';
        RETURN;
    END;

    SET LOCAL ROLE authenticated;
    PERFORM set_config(
      'request.jwt.claims',
      '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}',
      true
    );

    IF v_grant THEN
      -- cross-user SELECT must see nothing
      SELECT count(*) INTO v_rows
        FROM public.conversations
       WHERE user_id = '00000000-0000-0000-0000-0000000000a2';
      IF v_rows <> 0 THEN
        RAISE EXCEPTION 'RLS VERIFY FAILED: conversations cross-user SELECT visible';
      END IF;
      RAISE NOTICE '3.12 conversations PASS: cross-user SELECT invisible';

      -- cross-user INSERT must be rejected
      BEGIN
        INSERT INTO public.conversations (user_id, mode)
        VALUES ('00000000-0000-0000-0000-0000000000a2', 'cs_assistant');
        RAISE EXCEPTION 'RLS VERIFY FAILED: conversations allowed cross-user insert';
      EXCEPTION
        WHEN insufficient_privilege THEN
          RAISE NOTICE '3.12 conversations PASS: cross-user insert rejected';
      END;

      -- cross-user UPDATE/DELETE must be a no-op (policy filters the row out)
      DELETE FROM public.conversations
       WHERE id = v_bconv
       RETURNING id INTO v_rows;
      IF v_rows IS NOT NULL THEN
        RAISE EXCEPTION 'RLS VERIFY FAILED: conversations allowed cross-user delete';
      END IF;
    ELSE
      -- the chain grants nothing on conversations: reads and writes must be
      -- table-permission denied, which is itself the passing posture here
      BEGIN
        SELECT count(*) INTO v_rows
          FROM public.conversations
         WHERE user_id = '00000000-0000-0000-0000-0000000000a2';
        RAISE EXCEPTION 'RLS VERIFY FAILED: conversations readable by authenticated without a grant';
      EXCEPTION
        WHEN insufficient_privilege THEN
          RAISE NOTICE '3.12 conversations PASS: table not exposed to authenticated (no grant in chain)';
      END;
    END IF;

    -- a message may not attach to another user's conversation: RLS on
    -- ai_chat_messages passes (own user_id), the ownership FK must reject
    BEGIN
      INSERT INTO public.ai_chat_messages (user_id, role, content, mode, conversation_id)
      VALUES ('00000000-0000-0000-0000-0000000000a1', 'user', 'intruder', 'cs_assistant', v_bconv);
      RAISE EXCEPTION 'RLS VERIFY FAILED: messages allowed attaching to another user''s conversation';
    EXCEPTION
      WHEN foreign_key_violation THEN
        RAISE NOTICE '3.12 messages PASS: cross-user conversation attach rejected by ownership FK';
    END;

    IF NOT v_grant THEN
      -- no-grant path: verify message-attach + cascade via the session
      -- superuser (a B-owned message, then delete the conversation)
      SET LOCAL ROLE postgres;
      INSERT INTO public.ai_chat_messages (user_id, role, content, mode, conversation_id)
      VALUES ('00000000-0000-0000-0000-0000000000a2', 'user', 'B harness message', 'cs_assistant', v_bconv);
      DELETE FROM public.conversations WHERE id = v_bconv;
      SELECT count(*) INTO v_rows FROM public.ai_chat_messages WHERE conversation_id = v_bconv;
      IF v_rows <> 0 THEN
        RAISE EXCEPTION 'RLS VERIFY FAILED: conversation delete did not cascade its messages';
      END IF;
      RAISE NOTICE '3.12 conversations PASS: message-attach + FK cascade verified (session superuser)';
    END IF;
  END
  $t312b$;
  -- 3.13 SECURITY DEFINER functions must not be anon-executable --------------
  -- Postgres grants EXECUTE on a new function to PUBLIC by default, and a
  -- REVOKE that names only `anon` leaves that inherited grant in place. For a
  -- SECURITY DEFINER function that means a signed-out caller can run the body
  -- with the definer's rights, with only the body's own guard in the way.
  -- Convention (supabase/migrations/README.md, rule 4): a new SECURITY DEFINER
  -- function ships with `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon;` and the
  -- explicit grants it needs. This block fails the harness when one does not.
  -- Trigger functions are exempt: Postgres refuses to call them directly, so
  -- their default grant is inert.
  DO $t313$
  DECLARE
    v_offenders text;
  BEGIN
    SELECT string_agg(
             format('%I.%I(%s)', n.nspname, p.proname,
                    pg_get_function_identity_arguments(p.oid)),
             ', ' ORDER BY p.proname)
      INTO v_offenders
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.prosecdef
       AND p.prorettype NOT IN ('pg_catalog.trigger'::regtype,
                                'pg_catalog.event_trigger'::regtype)
       AND has_function_privilege('anon', p.oid, 'EXECUTE');

    IF v_offenders IS NOT NULL THEN
      RAISE EXCEPTION
        'RLS VERIFY FAILED: SECURITY DEFINER function(s) executable by anon, add REVOKE ... FROM PUBLIC, anon: %',
        v_offenders;
    END IF;

    RAISE NOTICE '3.13 PASS: no SECURITY DEFINER function in public is executable by anon';
  END
  $t313$;
  -- 3.14 PostgREST-exposed helpers must not be anon-executable --------------
  -- 3.13 only sweeps SECURITY DEFINER functions. The two analytics helpers are
  -- invoker-rights, so they slip past it while the baseline still carries
  -- explicit `anon` grants on them (20261031000000_baseline.sql:4546, 4552).
  -- trw_redeem_access_code is SECURITY DEFINER and 3.13 covers its anon grant,
  -- but it is pinned here explicitly anyway: 20261216140733 revoked only
  -- `public` on it, and on an environment where the baseline `anon` grant
  -- (line 4633) was never removed by 20261130120000 that grant survives. A
  -- revoke that names only `public` does not remove a grant that names `anon`
  -- explicitly, and PUBLIC reaches anon as well, so the grant state has to be
  -- checked from the catalog, per role, including the expected grants 3.13
  -- never asserts (postgres/service_role on all three, authenticated on the
  -- redeem-code RPC only).
  -- Deliberately NOT verifying by calling any of them: a live grant would
  -- execute, and these helpers delete rows. Read has_function_privilege against
  -- the function oid instead, which is catalog-only.
  DO $t314$
  DECLARE
    v_fn        record;
    v_found     integer := 0;
    v_offenders text := '';
    v_missing   text := '';
    v_anon      boolean;
    v_pg        boolean;
    v_service   boolean;
    v_auth      boolean;
    v_auth_want boolean;
  BEGIN
    FOR v_fn IN
      SELECT p.oid,
             format('%I.%I(%s)', n.nspname, p.proname,
                    pg_get_function_identity_arguments(p.oid)) AS label,
             p.proname
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public'
         AND p.proname IN ('delete_all_analytics',
                           'delete_old_analytics',
                           'trw_redeem_access_code')
    LOOP
      v_found := v_found + 1;
      -- authenticated is granted on the redeem-code RPC only; nothing in the
      -- app calls the analytics helpers as a signed-in user.
      v_auth_want := (v_fn.proname = 'trw_redeem_access_code');

      v_anon    := has_function_privilege('anon', v_fn.oid, 'EXECUTE');
      v_pg      := has_function_privilege('postgres', v_fn.oid, 'EXECUTE');
      v_service := has_function_privilege('service_role', v_fn.oid, 'EXECUTE');
      v_auth    := has_function_privilege('authenticated', v_fn.oid, 'EXECUTE');

      IF v_anon THEN
        v_offenders := v_offenders || v_fn.label || ' (anon) ';
      END IF;
      IF NOT v_pg THEN
        v_missing := v_missing || v_fn.label || ' (postgres) ';
      END IF;
      IF NOT v_service THEN
        v_missing := v_missing || v_fn.label || ' (service_role) ';
      END IF;
      IF v_auth <> v_auth_want THEN
        IF v_auth_want THEN
          v_missing := v_missing || v_fn.label || ' (authenticated) ';
        ELSE
          v_offenders := v_offenders || v_fn.label || ' (authenticated) ';
        END IF;
      END IF;
    END LOOP;

    -- A dropped/renamed helper must fail loudly, not pass by never matching.
    IF v_found <> 3 THEN
      RAISE EXCEPTION
        'RLS VERIFY FAILED: expected 3 helper functions (delete_all_analytics, delete_old_analytics, trw_redeem_access_code) in schema public, found %',
        v_found;
    END IF;

    IF v_offenders <> '' THEN
      RAISE EXCEPTION
        'RLS VERIFY FAILED: helper function(s) executable by a role that should not have EXECUTE, revoke it in a migration: %',
        v_offenders;
    END IF;

    IF v_missing <> '' THEN
      RAISE EXCEPTION
        'RLS VERIFY FAILED: helper function(s) missing an expected EXECUTE grant: %',
        v_missing;
    END IF;

    RAISE NOTICE '3.14 PASS: anon holds no EXECUTE on delete_all_analytics, delete_old_analytics or trw_redeem_access_code; postgres + service_role hold it on all three, authenticated on trw_redeem_access_code only';
  END
  $t314$;

ROLLBACK;

-- ----------------------------------------------------------------------------
-- Section 4: student_subject_overrides (#528) --------------------------------
--   A per-student delta table keyed by term. The assertions the issue names:
--   4a  the table ships with RLS forced, one policy per operation, and the
--       explicit revokes that keep anon out (this fails the build if a later
--       migration recreates the table without them);
--   4b  the unique key rejects a second row for the same student, subject and
--       term;
--   4c  a signed-in student reads and writes only their own rows, verified
--       against a second account;
--   4d  an anonymous caller reads nothing.
-- ----------------------------------------------------------------------------
BEGIN;

-- 4a: shape and privileges, inspected as the connecting role (policies and
-- grants are catalog facts, not row behaviour).
DO $t40$
DECLARE
  v_forced     boolean;
  v_policies   int;
  v_anon_read  boolean;
  v_auth_write boolean;
BEGIN
  SELECT (c.relrowsecurity AND c.relforcerowsecurity) INTO v_forced
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relname = 'student_subject_overrides';

  IF v_forced IS DISTINCT FROM true THEN
    RAISE EXCEPTION '4a FAIL: public.student_subject_overrides must have RLS enabled AND forced';
  END IF;

  SELECT count(*) INTO v_policies
    FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'student_subject_overrides';

  IF v_policies < 4 THEN
    RAISE EXCEPTION '4a FAIL: expected one policy per operation on student_subject_overrides, found %', v_policies;
  END IF;

  v_anon_read := has_table_privilege('anon', 'public.student_subject_overrides', 'SELECT');
  IF v_anon_read THEN
    RAISE EXCEPTION '4a FAIL: anon holds SELECT on student_subject_overrides; revoke it explicitly from public and anon';
  END IF;

  v_auth_write := has_table_privilege('authenticated', 'public.student_subject_overrides', 'INSERT');
  IF NOT v_auth_write THEN
    RAISE EXCEPTION '4a FAIL: authenticated lost INSERT on student_subject_overrides';
  END IF;

  RAISE NOTICE '4a PASS: overrides table has RLS forced, one policy per operation, no anon grant, authenticated writes';
END
$t40$;

-- Fixtures: two cohort subjects for level 2 / semester 1, one subject outside
-- that cohort. Inserted as the connecting role so RLS on subjects is not in
-- the way.
INSERT INTO public.subjects (id, name, name_en, level, semester, show_on_home, status)
VALUES
  ('00000000-0000-0000-0000-0000000000e1', 'RLS harness cohort one', 'Harness cohort one', 2, 1, true, 'approved'),
  ('00000000-0000-0000-0000-0000000000e2', 'RLS harness cohort two', 'Harness cohort two', 2, 1, true, 'approved'),
  ('00000000-0000-0000-0000-0000000000e3', 'RLS harness summer course', 'Harness summer course', 3, 1, true, 'approved')
ON CONFLICT (id) DO NOTHING;

-- 4b and 4c: student A writes their own deviations and cannot write B's; the
-- unique key rejects the duplicate.
SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claims',
  '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}',
  true
);

DO $t41$
DECLARE
  v_own        int;
  v_dup_failed boolean := false;
BEGIN
  INSERT INTO public.student_subject_overrides
    (user_id, subject_id, academic_year, semester, action, tag)
  VALUES
    ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e3', 2026, 1, 'add', 'summer'),
    ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e2', 2026, 1, 'hide', NULL);

  SELECT count(*) INTO v_own
    FROM public.student_subject_overrides
   WHERE user_id = '00000000-0000-0000-0000-0000000000a1';
  IF v_own <> 2 THEN
    RAISE EXCEPTION '4b FAIL: expected 2 own override rows, found %', v_own;
  END IF;

  BEGIN
    INSERT INTO public.student_subject_overrides
      (user_id, subject_id, academic_year, semester, action, tag)
    VALUES
      ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e3', 2026, 1, 'hide', NULL);
  EXCEPTION
    WHEN unique_violation THEN
      v_dup_failed := true;
  END;

  IF NOT v_dup_failed THEN
    RAISE EXCEPTION '4b FAIL: a second row for the same student, subject and term was accepted';
  END IF;

  BEGIN
    INSERT INTO public.student_subject_overrides
      (user_id, subject_id, academic_year, semester, action, tag)
    VALUES
      ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000e1', 2026, 1, 'hide', NULL);
    RAISE EXCEPTION '4c FAIL: student A inserted an override row for student B';
  EXCEPTION
    WHEN insufficient_privilege OR check_violation THEN
      NULL;
  END;

  RAISE NOTICE '4b PASS: duplicate (student, subject, term) rejected; 4c PASS: cannot write another student''s row';
END
$t41$;

-- 4c: the second account sees none of A's rows.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claims',
  '{"sub": "00000000-0000-0000-0000-0000000000a2", "role": "authenticated"}',
  true
);

DO $t42$
DECLARE
  v_seen int;
BEGIN
  SELECT count(*) INTO v_seen
    FROM public.student_subject_overrides
   WHERE user_id = '00000000-0000-0000-0000-0000000000a1';
  IF v_seen <> 0 THEN
    RAISE EXCEPTION '4c FAIL: student B can read % override row(s) belonging to student A', v_seen;
  END IF;
  RAISE NOTICE '4c PASS: a second account reads none of the first account''s overrides';
END
$t42$;

-- 4d: anon reads nothing. The grant is revoked, so this is a privilege error
-- rather than an empty result; either is acceptable only when no row is seen.
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);

DO $t43$
DECLARE
  v_visible int := NULL;
BEGIN
  BEGIN
    SELECT count(*) INTO v_visible FROM public.student_subject_overrides;
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_visible := 0;
  END;

  IF coalesce(v_visible, 0) <> 0 THEN
    RAISE EXCEPTION '4d FAIL: anon can read % row(s) of student_subject_overrides', v_visible;
  END IF;

  RAISE NOTICE '4d PASS: anon reads nothing from student_subject_overrides';
END
$t43$;

ROLLBACK;

-- ----------------------------------------------------------------------------
-- Section 5: student_effective_subjects (#529) -------------------------------
--   The one derived definition every consumer reads: cohort defaults + the
--   term's adds - the term's hides.
--   5a  a term with no overrides returns exactly the cohort defaults;
--   5b  an add and a hide for the same term both show up;
--   5c  neither leaks into another term;
--   5d  a second account gets their own list, never the first account's adds;
--   5e  the function is SECURITY INVOKER and anon cannot execute it.
-- ----------------------------------------------------------------------------
BEGIN;

DO $t50$
DECLARE
  v_invoker boolean;
  v_anon_exec boolean;
BEGIN
  SELECT (NOT p.prosecdef) INTO v_invoker
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'student_effective_subjects';

  IF v_invoker IS DISTINCT FROM true THEN
    RAISE EXCEPTION '5e FAIL: public.student_effective_subjects must be SECURITY INVOKER, not SECURITY DEFINER';
  END IF;

  v_anon_exec := has_function_privilege(
    'anon',
    'public.student_effective_subjects(integer, integer)',
    'EXECUTE'
  );
  IF v_anon_exec THEN
    RAISE EXCEPTION '5e FAIL: anon can execute student_effective_subjects; revoke it from public and anon';
  END IF;

  RAISE NOTICE '5e PASS: effective-subjects function is SECURITY INVOKER and not anon-executable';
END
$t50$;

INSERT INTO public.subjects (id, name, name_en, level, semester, show_on_home, status)
VALUES
  ('00000000-0000-0000-0000-0000000000e1', 'RLS harness cohort one', 'Harness cohort one', 2, 1, true, 'approved'),
  ('00000000-0000-0000-0000-0000000000e2', 'RLS harness cohort two', 'Harness cohort two', 2, 1, true, 'approved'),
  ('00000000-0000-0000-0000-0000000000e3', 'RLS harness summer course', 'Harness summer course', 3, 1, true, 'approved'),
  ('00000000-0000-0000-0000-0000000000e4', 'RLS harness next semester', 'Harness next semester', 2, 2, true, 'approved')
ON CONFLICT (id) DO NOTHING;

UPDATE public.profiles SET level = 2, semester = 1
 WHERE id IN ('00000000-0000-0000-0000-0000000000a1',
              '00000000-0000-0000-0000-0000000000a2');

SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claims',
  '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}',
  true
);

DO $t51$
DECLARE
  v_names text[];
  v_expected text[];
BEGIN
  -- 5a: no overrides yet, so the list is the cohort and nothing else. The
  -- replay database ships the real catalog, so the cohort is whatever the
  -- subjects table holds for the student's level and semester — the
  -- expectation is read from the catalog with the same rule the function
  -- documents (level match or no level; semester match or no semester), not
  -- assumed to be empty.
  SELECT array_agg(name ORDER BY name) INTO v_expected
    FROM public.subjects
   WHERE (level = 2 OR level IS NULL)
     AND (semester = 1 OR semester IS NULL);

  SELECT array_agg(name ORDER BY name) INTO v_names
    FROM public.student_effective_subjects(2026, 1);

  IF v_names IS DISTINCT FROM v_expected THEN
    RAISE EXCEPTION '5a FAIL: expected exactly the level-2 semester-1 cohort catalog (% subject(s)), got %',
      coalesce(array_length(v_expected, 1), 0), v_names;
  END IF;

  RAISE NOTICE '5a PASS: a term with no overrides returns exactly the cohort defaults (% subject(s))',
    coalesce(array_length(v_expected, 1), 0);
END
$t51$;

DO $t52$
DECLARE
  v_names text[];
  v_expected text[];
  v_sources text[];
BEGIN
  INSERT INTO public.student_subject_overrides
    (user_id, subject_id, academic_year, semester, action, tag)
  VALUES
    ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e3', 2026, 1, 'add', 'summer'),
    ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e2', 2026, 1, 'hide', NULL);

  -- 5b: the add appears (outside the cohort catalog) and the hide disappears,
  -- against the same catalog-derived cohort 5a used.
  SELECT array_agg(name ORDER BY name) INTO v_expected
    FROM (
      SELECT s.name
        FROM public.subjects s
       WHERE (s.level = 2 OR s.level IS NULL)
         AND (s.semester = 1 OR s.semester IS NULL)
         AND s.id <> '00000000-0000-0000-0000-0000000000e2'
      UNION
      SELECT 'RLS harness summer course'
    ) expected;

  SELECT array_agg(name ORDER BY name) INTO v_names
    FROM public.student_effective_subjects(2026, 1);

  IF v_names IS DISTINCT FROM v_expected THEN
    RAISE EXCEPTION '5b FAIL: expected the hide to remove cohort two and the add to bring the summer course, got %', v_names;
  END IF;

  SELECT array_agg(DISTINCT source) INTO v_sources
    FROM public.student_effective_subjects(2026, 1);
  IF NOT ('cohort' = ANY(v_sources) AND 'added' = ANY(v_sources)) THEN
    RAISE EXCEPTION '5b FAIL: expected both a cohort row and an added row, got sources %', v_sources;
  END IF;

  RAISE NOTICE '5b PASS: an add and a hide for the same term both show up in the list';
END
$t52$;

DO $t53$
DECLARE
  v_names text[];
  v_expected text[];
BEGIN
  -- 5c: the next term is untouched by this term's deviations — it is the
  -- cohort catalog again, add and hide both gone.
  SELECT array_agg(name ORDER BY name) INTO v_expected
    FROM public.subjects
   WHERE (level = 2 OR level IS NULL)
     AND (semester = 1 OR semester IS NULL);

  SELECT array_agg(name ORDER BY name) INTO v_names
    FROM public.student_effective_subjects(2027, 1);

  IF v_names IS DISTINCT FROM v_expected THEN
    RAISE EXCEPTION '5c FAIL: overrides leaked into another term, got %', v_names;
  END IF;

  RAISE NOTICE '5c PASS: overrides do not leak into another term';
END
$t53$;

-- 5d: the second account sees its own cohort and none of A's additions.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claims',
  '{"sub": "00000000-0000-0000-0000-0000000000a2", "role": "authenticated"}',
  true
);

DO $t54$
DECLARE
  v_names text[];
  v_expected text[];
BEGIN
  SELECT array_agg(name ORDER BY name) INTO v_expected
    FROM public.subjects
   WHERE (level = 2 OR level IS NULL)
     AND (semester = 1 OR semester IS NULL);

  SELECT array_agg(name ORDER BY name) INTO v_names
    FROM public.student_effective_subjects(2026, 1);

  IF v_names IS DISTINCT FROM v_expected THEN
    RAISE EXCEPTION '5d FAIL: expected the second account''s own cohort only, got %', v_names;
  END IF;

  RAISE NOTICE '5d PASS: a second account gets their own list, not the first account''s adds';
END
$t54$;

-- 5f: anon cannot call it at all.
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);

DO $t55$
DECLARE
  v_rows int := NULL;
BEGIN
  BEGIN
    SELECT count(*) INTO v_rows FROM public.student_effective_subjects(2026, 1);
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_rows := 0;
  END;

  IF coalesce(v_rows, 0) <> 0 THEN
    RAISE EXCEPTION '5f FAIL: anon read % row(s) from student_effective_subjects', v_rows;
  END IF;

  RAISE NOTICE '5f PASS: anon reads nothing from the effective-subjects function';
END
$t55$;

ROLLBACK;

-- ----------------------------------------------------------------------------
-- Section 6: schema_migrations + get_latest_applied_migration (#554) ---------
--   Service-role-only migration tracking ledger and status RPC.
--   6a  table has RLS enabled and forced, zero grants for anon/authenticated,
--       and service_role grants; RPC is SECURITY DEFINER, revoked from anon
--       and authenticated, and executable by service_role;
--   6b  anon and authenticated cannot read the table or execute the RPC;
--   6c  service_role reads the seeded tracking baseline via RPC, observes a
--       newly inserted higher version via RPC, and invalid version formats are
--       rejected by the CHECK constraint.
-- ----------------------------------------------------------------------------
BEGIN;

DO $t60$
DECLARE
  v_forced        boolean;
  v_definer       boolean;
  v_anon_tbl      boolean;
  v_auth_tbl      boolean;
  v_service_tbl   boolean;
  v_anon_fn       boolean;
  v_auth_fn       boolean;
  v_service_fn    boolean;
BEGIN
  SELECT (c.relrowsecurity AND c.relforcerowsecurity) INTO v_forced
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relname = 'schema_migrations';

  IF v_forced IS DISTINCT FROM true THEN
    RAISE EXCEPTION '6a FAIL: public.schema_migrations must have RLS enabled AND forced';
  END IF;

  v_anon_tbl := has_table_privilege('anon', 'public.schema_migrations', 'SELECT')
             OR has_table_privilege('anon', 'public.schema_migrations', 'INSERT');
  IF v_anon_tbl THEN
    RAISE EXCEPTION '6a FAIL: anon holds privileges on public.schema_migrations; revoke from public and anon';
  END IF;

  v_auth_tbl := has_table_privilege('authenticated', 'public.schema_migrations', 'SELECT')
             OR has_table_privilege('authenticated', 'public.schema_migrations', 'INSERT');
  IF v_auth_tbl THEN
    RAISE EXCEPTION '6a FAIL: authenticated holds privileges on public.schema_migrations; revoke from authenticated';
  END IF;

  v_service_tbl := has_table_privilege('service_role', 'public.schema_migrations', 'SELECT')
               AND has_table_privilege('service_role', 'public.schema_migrations', 'INSERT');
  IF NOT v_service_tbl THEN
    RAISE EXCEPTION '6a FAIL: service_role lost SELECT/INSERT on public.schema_migrations';
  END IF;

  SELECT p.prosecdef INTO v_definer
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'get_latest_applied_migration';

  IF v_definer IS DISTINCT FROM true THEN
    RAISE EXCEPTION '6a FAIL: public.get_latest_applied_migration() must exist as SECURITY DEFINER';
  END IF;

  v_anon_fn := has_function_privilege('anon', 'public.get_latest_applied_migration()', 'EXECUTE');
  IF v_anon_fn THEN
    RAISE EXCEPTION '6a FAIL: anon can execute public.get_latest_applied_migration()';
  END IF;

  v_auth_fn := has_function_privilege('authenticated', 'public.get_latest_applied_migration()', 'EXECUTE');
  IF v_auth_fn THEN
    RAISE EXCEPTION '6a FAIL: authenticated can execute public.get_latest_applied_migration()';
  END IF;

  v_service_fn := has_function_privilege('service_role', 'public.get_latest_applied_migration()', 'EXECUTE');
  IF NOT v_service_fn THEN
    RAISE EXCEPTION '6a FAIL: service_role cannot execute public.get_latest_applied_migration()';
  END IF;

  RAISE NOTICE '6a PASS: schema_migrations and get_latest_applied_migration() have service_role-only posture';
END
$t60$;

-- 6b: anon and authenticated are blocked from both table and RPC.
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);

DO $t61$
DECLARE
  v_seen int := NULL;
BEGIN
  BEGIN
    SELECT count(*) INTO v_seen FROM public.schema_migrations;
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_seen := 0;
  END;

  IF coalesce(v_seen, 0) <> 0 THEN
    RAISE EXCEPTION '6b FAIL: anon read % row(s) from public.schema_migrations', v_seen;
  END IF;

  BEGIN
    PERFORM * FROM public.get_latest_applied_migration();
    RAISE EXCEPTION '6b FAIL: anon executed public.get_latest_applied_migration()';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  RAISE NOTICE '6b PASS: anon blocked from schema_migrations and get_latest_applied_migration()';
END
$t61$;

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claims',
  '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}',
  true
);

DO $t62$
DECLARE
  v_seen int := NULL;
BEGIN
  BEGIN
    SELECT count(*) INTO v_seen FROM public.schema_migrations;
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_seen := 0;
  END;

  IF coalesce(v_seen, 0) <> 0 THEN
    RAISE EXCEPTION '6b FAIL: authenticated read % row(s) from public.schema_migrations', v_seen;
  END IF;

  BEGIN
    PERFORM * FROM public.get_latest_applied_migration();
    RAISE EXCEPTION '6b FAIL: authenticated executed public.get_latest_applied_migration()';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  RAISE NOTICE '6b PASS: authenticated blocked from schema_migrations and get_latest_applied_migration()';
END
$t62$;

-- 6c: service_role reads baseline and newly recorded migration; malformed
-- version is rejected by the CHECK constraint.
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"role": "service_role"}', true);

DO $t63$
DECLARE
  v_row        record;
  v_bad_failed boolean := false;
BEGIN
  SELECT version, name, source INTO v_row
    FROM public.get_latest_applied_migration();

  IF v_row.version IS NULL OR v_row.version < '20261231000100' THEN
    RAISE EXCEPTION '6c FAIL: expected seeded migration version >= 20261231000100, got %', v_row.version;
  END IF;

  INSERT INTO public.schema_migrations (version, name)
  VALUES ('20991231235959', 'rls_harness_probe');

  SELECT version, name, source INTO v_row
    FROM public.get_latest_applied_migration();

  IF v_row.version <> '20991231235959'
     OR v_row.name <> 'rls_harness_probe'
     OR v_row.source <> 'public.schema_migrations' THEN
    RAISE EXCEPTION '6c FAIL: expected RPC to return newly recorded migration, got (%, %, %)',
      v_row.version, v_row.name, v_row.source;
  END IF;

  BEGIN
    INSERT INTO public.schema_migrations (version, name)
    VALUES ('not-a-timestamp', 'bad_version');
  EXCEPTION
    WHEN check_violation THEN
      v_bad_failed := true;
  END;

  IF NOT v_bad_failed THEN
    RAISE EXCEPTION '6c FAIL: malformed version string was accepted by public.schema_migrations';
  END IF;

  RAISE NOTICE '6c PASS: service_role reads/records migrations via RPC and version format CHECK holds';
END
$t63$;

ROLLBACK;

DO $summary$
BEGIN
  RAISE NOTICE 'RLS VERIFY COMPLETE: Sections 1-2 asserted, Section 3-6 behavioral blocks passed (or explicitly SKIPped).';
END
$summary$;
