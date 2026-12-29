-- Student mistakes bank ("أخطائي") — per-user log of wrong answers.
--
-- Two sources feed the same table:
--   * 'quiz'   — rows materialized server-side by sync_quiz_mistakes()
--                from finished quiz_attempts/quiz_answers where
--                is_correct = false. The RPC is SECURITY DEFINER so it can
--                read quiz_questions.correct_answer (column-grant revoked
--                from authenticated in 20261108090003) and resolve the
--                correct option text without ever exposing the key to the
--                client.
--   * 'manual' — rows the student adds by hand for offline study mistakes.
--
-- Ownership is enforced by RLS (user_id = auth.uid()); the sync RPC runs
-- as the function owner and bypasses RLS, but always stamps auth.uid().

CREATE TABLE IF NOT EXISTS public.student_mistakes (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  source text NOT NULL DEFAULT 'manual',
  status text NOT NULL DEFAULT 'needs_review',
  subject text,
  quiz_title text,
  question_text text NOT NULL,
  question_options jsonb,
  correct_answer text,
  wrong_answer text,
  explanation text,
  note text,
  quiz_id uuid,
  quiz_attempt_id uuid,
  question_id uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  mastered_at timestamp with time zone,
  CONSTRAINT student_mistakes_pkey PRIMARY KEY (id),
  CONSTRAINT student_mistakes_user_id_fkey FOREIGN KEY (user_id)
    REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT student_mistakes_source_check CHECK (source = ANY (ARRAY['manual','quiz'])),
  CONSTRAINT student_mistakes_status_check CHECK (status = ANY (ARRAY['needs_review','mastered']))
);

ALTER TABLE public.student_mistakes ENABLE ROW LEVEL SECURITY;

-- One mistakes row per (student, quiz question): re-syncing attempts is a
-- no-op for questions already logged. Manual rows (question_id NULL) are
-- exempt from dedupe.
CREATE UNIQUE INDEX IF NOT EXISTS student_mistakes_quiz_question_key
  ON public.student_mistakes (user_id, question_id)
  WHERE question_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_student_mistakes_user_status
  ON public.student_mistakes (user_id, status);

CREATE INDEX IF NOT EXISTS idx_student_mistakes_user_created
  ON public.student_mistakes (user_id, created_at DESC);

DROP TRIGGER IF EXISTS tr_update_student_mistakes_updated_at ON public.student_mistakes;
CREATE TRIGGER tr_update_student_mistakes_updated_at
  BEFORE UPDATE ON public.student_mistakes
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Owner-only access: a student reads/writes their own rows and nothing else.
CREATE POLICY student_mistakes_select_own ON public.student_mistakes
  AS PERMISSIVE FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY student_mistakes_insert_own ON public.student_mistakes
  AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY student_mistakes_update_own ON public.student_mistakes
  AS PERMISSIVE FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY student_mistakes_delete_own ON public.student_mistakes
  AS PERMISSIVE FOR DELETE TO authenticated
  USING (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_mistakes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_mistakes TO service_role;

-- Materialize wrong answers from finished attempts into the mistakes bank.
-- Idempotent: the partial unique index above makes repeat calls cheap.
-- Returns the number of rows inserted.
CREATE OR REPLACE FUNCTION public.sync_quiz_mistakes()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inserted integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'sync_quiz_mistakes requires an authenticated caller';
  END IF;

  INSERT INTO public.student_mistakes (
    user_id, source, status,
    subject, quiz_title,
    question_text, question_options,
    correct_answer, wrong_answer, explanation,
    quiz_id, quiz_attempt_id, question_id
  )
  SELECT
    auth.uid(),
    'quiz',
    'needs_review',
    qz.subject,
    qz.title,
    qq.question,
    qq.options,
    -- options is a jsonb array of choice strings; correct_answer and
    -- selected_option are 0-based indexes into it.
    qq.options ->> qq.correct_answer,
    CASE
      WHEN a.selected_option IS NOT NULL
        THEN qq.options ->> a.selected_option
      ELSE NULL
    END,
    qq.explanation,
    t.quiz_id,
    a.attempt_id,
    a.question_id
  FROM public.quiz_answers a
  JOIN public.quiz_attempts t ON t.id = a.attempt_id
  JOIN public.quiz_questions qq ON qq.id = a.question_id
  LEFT JOIN public.quizzes qz ON qz.id = t.quiz_id
  WHERE t.user_id = auth.uid()
    AND t.finished_at IS NOT NULL
    AND a.is_correct = false
  ON CONFLICT (user_id, question_id) WHERE question_id IS NOT NULL
  DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_quiz_mistakes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_quiz_mistakes() TO authenticated;
GRANT EXECUTE ON FUNCTION public.sync_quiz_mistakes() TO service_role;
