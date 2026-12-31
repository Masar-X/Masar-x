-- Soft-delete for student_mistakes (#579).
--
-- Hard-deleting a quiz-sourced row removed the conflict target
-- (student_mistakes_quiz_question_key on (user_id, question_id)), so the next
-- sync_quiz_mistakes() call re-materialized the mistake from quiz_answers.
-- Stamping deleted_at instead keeps the (user_id, question_id) row in place
-- so ON CONFLICT DO NOTHING skips it permanently, while list() filters
-- deleted_at IS NULL.

ALTER TABLE public.student_mistakes
  ADD COLUMN IF NOT EXISTS deleted_at timestamp with time zone;

COMMENT ON COLUMN public.student_mistakes.deleted_at IS
  'Soft-delete timestamp. Preserves the (user_id, question_id) row so sync_quiz_mistakes() ON CONFLICT DO NOTHING does not re-materialize a deleted quiz mistake.';

-- Serving index for active-row listings (WHERE deleted_at IS NULL ORDER BY created_at DESC).
CREATE INDEX IF NOT EXISTS idx_student_mistakes_user_active_created
  ON public.student_mistakes (user_id, created_at DESC)
  WHERE deleted_at IS NULL;
