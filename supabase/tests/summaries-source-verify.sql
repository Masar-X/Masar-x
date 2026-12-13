-- ============================================================================
-- Spec 071 (#465): official vs community material — RLS, source guard, view.
--
-- Run after 20261213120000_official_vs_community_material.sql, the same way as
-- rls-verify.sql:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/summaries-source-verify.sql
--
-- Everything runs inside ONE transaction that ends in ROLLBACK: the seeded auth
-- users, admins rows and summaries never persist. A failed assertion RAISEs and
-- aborts the run (ON_ERROR_STOP=1 makes psql exit non-zero).
--
-- Actors (fixed uuids, seeded below):
--   A  ...4651  student            (no admins row)
--   B  ...4652  doctor
--   C  ...4653  student_admin      (is_admin() but not is_doctor_or_admin())
--   D  ...4654  admin              (submits official material)
--   E  ...4655  admin              (reviews D's submission)
-- ============================================================================
BEGIN;

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000004651'),
  ('00000000-0000-0000-0000-000000004652'),
  ('00000000-0000-0000-0000-000000004653'),
  ('00000000-0000-0000-0000-000000004654'),
  ('00000000-0000-0000-0000-000000004655');

INSERT INTO public.admins (user_id, role) VALUES
  ('00000000-0000-0000-0000-000000004652', 'doctor'),
  ('00000000-0000-0000-0000-000000004653', 'student_admin'),
  ('00000000-0000-0000-0000-000000004654', 'admin'),
  ('00000000-0000-0000-0000-000000004655', 'admin');

-- Seed as the migration role (bypasses RLS; the guard's is_system branch).
INSERT INTO public.summaries (id, title, subject, year, department, content, status, source, user_id)
VALUES
  ('00000000-0000-0000-0000-00000000a001', 's071 community approved', 's071', '1', 'd', 'c', 'approved', 'community', '00000000-0000-0000-0000-000000004651'),
  ('00000000-0000-0000-0000-00000000a002', 's071 community pending',  's071', '1', 'd', 'c', 'pending',  'community', '00000000-0000-0000-0000-000000004651'),
  ('00000000-0000-0000-0000-00000000a003', 's071 official approved',  's071', '1', 'd', 'c', 'approved', 'official',  '00000000-0000-0000-0000-000000004652'),
  ('00000000-0000-0000-0000-00000000a004', 's071 official pending',   's071', '1', 'd', 'c', 'pending',  'official',  '00000000-0000-0000-0000-000000004654');

UPDATE public.summaries
   SET verified_by = '00000000-0000-0000-0000-000000004652',
       verified_at = now()
 WHERE id = '00000000-0000-0000-0000-00000000a003';

-- 1. Migration shape --------------------------------------------------------
DO $t1$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'summaries'
     AND column_name IN ('source', 'verified_by', 'verified_at', 'term');
  IF n <> 4 THEN RAISE EXCEPTION '071.1 FAIL: expected 4 new summaries columns, found %', n; END IF;

  SELECT count(*) INTO n FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'summaries_with_ratings'
     AND column_name IN ('source', 'term', 'subject_id');
  IF n <> 3 THEN RAISE EXCEPTION '071.1 FAIL: view must expose source/term/subject_id, found %', n; END IF;

  BEGIN
    INSERT INTO public.summaries (title, subject, year, department, content, source)
    VALUES ('s071 bad source', 's071', '1', 'd', 'c', 'bogus');
    RAISE EXCEPTION '071.1 FAIL: source check constraint accepted an unknown value';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.summaries (title, subject, year, department, content, source, verified_by, verified_at)
    VALUES ('s071 stamped community', 's071', '1', 'd', 'c', 'community',
            '00000000-0000-0000-0000-000000004652', now());
    RAISE EXCEPTION '071.1 FAIL: a community row accepted a verification stamp';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  RAISE NOTICE '071.1 PASS: columns exist, view exposes provenance, source and stamp invariants hold';
END
$t1$;

-- 2. anon: approved community only -----------------------------------------
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
DO $t2$
DECLARE c_ok int; c_pending int; c_official int; v_official int;
BEGIN
  SELECT count(*) INTO c_ok       FROM public.summaries WHERE title = 's071 community approved';
  SELECT count(*) INTO c_pending  FROM public.summaries WHERE title = 's071 community pending';
  SELECT count(*) INTO c_official FROM public.summaries WHERE title = 's071 official approved';
  SELECT count(*) INTO v_official FROM public.summaries_with_ratings WHERE source = 'official';
  IF c_ok <> 1 THEN RAISE EXCEPTION '071.2 FAIL: anon cannot see approved community rows (%)', c_ok; END IF;
  IF c_pending <> 0 THEN RAISE EXCEPTION '071.2 FAIL: anon sees a pending community row'; END IF;
  IF c_official <> 0 THEN RAISE EXCEPTION '071.2 FAIL: anon sees official material (D2 b: signed-in only)'; END IF;
  IF v_official <> 0 THEN RAISE EXCEPTION '071.2 FAIL: anon sees official rows through summaries_with_ratings'; END IF;
  RAISE NOTICE '071.2 PASS: anon reads approved community rows only, table and view';
END
$t2$;
RESET ROLE;

-- 3. student A: reads official, writes community, cannot forge provenance ----
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role": "authenticated", "sub": "00000000-0000-0000-0000-000000004651"}', true);
DO $t3$
DECLARE n int; r record;
BEGIN
  SELECT count(*) INTO n FROM public.summaries WHERE title = 's071 official approved';
  IF n <> 1 THEN RAISE EXCEPTION '071.3 FAIL: a signed-in user cannot read official material'; END IF;

  -- Own community insert still works.
  INSERT INTO public.summaries (title, subject, year, department, content, user_id)
  VALUES ('s071 A community', 's071', '1', 'd', 'c', '00000000-0000-0000-0000-000000004651');

  -- Cannot insert official.
  BEGIN
    INSERT INTO public.summaries (title, subject, year, department, content, source, user_id)
    VALUES ('s071 A forged official', 's071', '1', 'd', 'c', 'official', '00000000-0000-0000-0000-000000004651');
    RAISE EXCEPTION '071.3 FAIL: a student inserted source=official';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Cannot self-stamp verification.
  INSERT INTO public.summaries (title, subject, year, department, content, verified_by, verified_at, user_id)
  VALUES ('s071 A stamped', 's071', '1', 'd', 'c',
          '00000000-0000-0000-0000-000000004652', now(),
          '00000000-0000-0000-0000-000000004651');
  SELECT * INTO r FROM public.summaries WHERE title = 's071 A stamped';
  IF r.verified_by IS NOT NULL OR r.verified_at IS NOT NULL THEN
    RAISE EXCEPTION '071.3 FAIL: a student wrote verification fields on insert';
  END IF;

  -- Cannot re-label an own row after the fact, nor stamp it.
  BEGIN
    UPDATE public.summaries SET source = 'official' WHERE title = 's071 A community';
    RAISE EXCEPTION '071.3 FAIL: an uploader re-labelled their own row as official';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.summaries SET verified_by = '00000000-0000-0000-0000-000000004651' WHERE title = 's071 A community';
    RAISE EXCEPTION '071.3 FAIL: an uploader wrote verified_by on their own row';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- A legitimate own edit is not blocked by the guard.
  UPDATE public.summaries SET content = 'edited' WHERE title = 's071 A community';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION '071.3 FAIL: owner edit of a community row was blocked'; END IF;

  RAISE NOTICE '071.3 PASS: student reads official, writes community, cannot forge or re-label';
END
$t3$;
RESET ROLE;

-- 4. student_admin C: may moderate, may not publish or rewrite official ------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role": "authenticated", "sub": "00000000-0000-0000-0000-000000004653"}', true);
DO $t4$
DECLARE n int;
BEGIN
  BEGIN
    INSERT INTO public.summaries (title, subject, year, department, content, source, user_id)
    VALUES ('s071 C official', 's071', '1', 'd', 'c', 'official', '00000000-0000-0000-0000-000000004653');
    RAISE EXCEPTION '071.4 FAIL: student_admin inserted source=official';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.summaries SET source = 'official' WHERE title = 's071 community approved';
    RAISE EXCEPTION '071.4 FAIL: student_admin promoted a row to official';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- is_admin() lets student_admin through the UPDATE policy; the guard must
  -- still refuse to rewrite official text.
  BEGIN
    UPDATE public.summaries SET content = 'rewritten by a moderator'
     WHERE id = '00000000-0000-0000-0000-00000000a003';
    RAISE EXCEPTION '071.4 FAIL: student_admin edited official content';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Moderating a community row is unchanged.
  UPDATE public.summaries SET status = 'approved' WHERE title = 's071 community pending';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION '071.4 FAIL: student_admin could no longer moderate a community row'; END IF;

  RAISE NOTICE '071.4 PASS: student_admin cannot publish, promote or rewrite official material';
END
$t4$;
RESET ROLE;

-- 5. doctor B: publishes official, promotes, demotes -------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role": "authenticated", "sub": "00000000-0000-0000-0000-000000004652"}', true);
DO $t5$
DECLARE r record;
BEGIN
  INSERT INTO public.summaries (title, subject, year, department, content, source, status, term, user_id)
  VALUES ('s071 B official', 's071', '1', 'd', 'c', 'official', 'pending', '2026-fall', '00000000-0000-0000-0000-000000004652');
  SELECT * INTO r FROM public.summaries WHERE title = 's071 B official';
  IF r.status <> 'approved' THEN RAISE EXCEPTION '071.5 FAIL: official insert kept status %', r.status; END IF;
  IF r.verified_by IS DISTINCT FROM '00000000-0000-0000-0000-000000004652'::uuid THEN RAISE EXCEPTION '071.5 FAIL: verified_by not recorded'; END IF;
  IF r.verified_at IS NULL THEN RAISE EXCEPTION '071.5 FAIL: verified_at not recorded'; END IF;
  IF r.term <> '2026-fall' THEN RAISE EXCEPTION '071.5 FAIL: term not stored'; END IF;

  -- Promotion of a community row.
  UPDATE public.summaries SET source = 'official' WHERE title = 's071 A community';
  SELECT * INTO r FROM public.summaries WHERE title = 's071 A community';
  IF r.source <> 'official' OR r.status <> 'approved' OR r.verified_by IS DISTINCT FROM '00000000-0000-0000-0000-000000004652'::uuid THEN
    RAISE EXCEPTION '071.5 FAIL: promotion did not approve/stamp the row (% / % / %)', r.source, r.status, r.verified_by;
  END IF;

  -- Editing approved official text keeps the stamp.
  UPDATE public.summaries SET content = 'revised by the doctor' WHERE title = 's071 B official';
  SELECT * INTO r FROM public.summaries WHERE title = 's071 B official';
  IF r.verified_by IS NULL OR r.verified_at IS NULL THEN
    RAISE EXCEPTION '071.5 FAIL: a content edit dropped the verification stamp';
  END IF;

  -- Demotion clears the stamp and returns the row to moderation.
  UPDATE public.summaries SET source = 'community' WHERE title = 's071 A community';
  SELECT * INTO r FROM public.summaries WHERE title = 's071 A community';
  IF r.verified_by IS NOT NULL OR r.verified_at IS NOT NULL THEN
    RAISE EXCEPTION '071.5 FAIL: demotion kept the verification stamp';
  END IF;
  IF r.status <> 'pending' THEN
    RAISE EXCEPTION '071.5 FAIL: demotion left the row at status %', r.status;
  END IF;

  RAISE NOTICE '071.5 PASS: doctor publishes official on insert, promotes, edits and demotes';
END
$t5$;
RESET ROLE;

-- 6. admin D submits, cannot self-approve; E reviews -------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role": "authenticated", "sub": "00000000-0000-0000-0000-000000004654"}', true);
DO $t6$
DECLARE r record;
BEGIN
  INSERT INTO public.summaries (title, subject, year, department, content, source, user_id)
  VALUES ('s071 D official', 's071', '1', 'd', 'c', 'official', '00000000-0000-0000-0000-000000004654');
  SELECT * INTO r FROM public.summaries WHERE title = 's071 D official';
  IF r.status <> 'pending' THEN RAISE EXCEPTION '071.6 FAIL: admin official insert skipped review (%)', r.status; END IF;
  IF r.verified_by IS NOT NULL THEN RAISE EXCEPTION '071.6 FAIL: admin submission was pre-stamped'; END IF;

  BEGIN
    UPDATE public.summaries SET status = 'approved' WHERE title = 's071 D official';
    RAISE EXCEPTION '071.6 FAIL: admin self-approved an official submission';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- A privileged actor still cannot type a stamp in: outside the approval
  -- transition the guard restores the stored (empty) provenance.
  UPDATE public.summaries SET verified_at = now() WHERE title = 's071 D official';
  SELECT * INTO r FROM public.summaries WHERE title = 's071 D official';
  IF r.verified_at IS NOT NULL OR r.verified_by IS NOT NULL THEN
    RAISE EXCEPTION '071.6 FAIL: verification fields were client-writable';
  END IF;

  RAISE NOTICE '071.6 PASS: admin submission waits for a different reviewer';
END
$t6$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role": "authenticated", "sub": "00000000-0000-0000-0000-000000004655"}', true);
DO $t7$
DECLARE r record; n int;
BEGIN
  UPDATE public.summaries SET status = 'approved' WHERE title = 's071 D official';
  SELECT * INTO r FROM public.summaries WHERE title = 's071 D official';
  IF r.status <> 'approved' OR r.verified_by IS DISTINCT FROM '00000000-0000-0000-0000-000000004655'::uuid THEN
    RAISE EXCEPTION '071.7 FAIL: independent review did not record the reviewer (% / %)', r.status, r.verified_by;
  END IF;

  -- An authenticated student sees every approved official row and no pending one.
  PERFORM set_config('request.jwt.claims', '{"role": "authenticated", "sub": "00000000-0000-0000-0000-000000004651"}', true);
  SELECT count(*) INTO n FROM public.summaries WHERE source = 'official' AND status = 'approved';
  IF n <> 3 THEN RAISE EXCEPTION '071.7 FAIL: approved official visibility was %, expected 3', n; END IF;
  SELECT count(*) INTO n FROM public.summaries WHERE id = '00000000-0000-0000-0000-00000000a004';
  IF n <> 0 THEN RAISE EXCEPTION '071.7 FAIL: a pending official row is visible to a student'; END IF;

  RAISE NOTICE '071.7 PASS: a different reviewer approves and is recorded';
END
$t7$;
RESET ROLE;

ROLLBACK;
