-- Mistake review quiz mode + ZANE AI explanations.
--
-- consecutive_correct: streak counter for the "اختبرني في أخطائي" review
--   mode. Two correct answers in a row promote the row to 'mastered'
--   (handled client-side via mistakeService.recordReviewResult, which keeps
--   mastered_at in sync). A wrong answer resets it to 0.
-- ai_explanation / ai_explained_at: cached "اشرحلي ليه غلطت" response from
--   ZANE so reopening the panel does not burn another AI call. Both are
--   nullable; rows written before this migration simply have no cache.

ALTER TABLE public.student_mistakes
  ADD COLUMN IF NOT EXISTS consecutive_correct integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ai_explanation text,
  ADD COLUMN IF NOT EXISTS ai_explained_at timestamp with time zone;

-- Streak is meaningless once mastered; keep the partial index small.
CREATE INDEX IF NOT EXISTS idx_student_mistakes_user_streak
  ON public.student_mistakes (user_id, consecutive_correct)
  WHERE status = 'needs_review';
