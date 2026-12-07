-- Spec 068 (#437): sync quizzes.lecture_id from a subject-scoped lecture_key match.
--
-- The spec-038 backfill anchored every non-user quiz to its subject (probe
-- 2026-12-04 on CORE: 24/24 approved rows carry subject_id), but rows linked
-- to a lecture only through the legacy lecture_key never received the FK
-- lecture_id. This sync fills ONLY NULL lecture_id rows whose
-- (subject_id, lecture_key) exactly matches one subject_lectures row —
-- idempotent, deterministic, safe to re-run. Rows touched by the UPDATE fire
-- the spec-037 audit/updated_at triggers (expected side effect).

update public.quizzes q
set lecture_id = sl.id
from public.subject_lectures sl
where q.lecture_id is null
  and q.lecture_key is not null
  and q.subject_id is not null
  and sl.subject_id is not distinct from q.subject_id
  and sl.lecture_key = q.lecture_key;

-- Guard (spec-038 invariant): any quiz carrying a subject string must be
-- subject-anchored; the sync above must not have broken that.
do $$
declare
  unlinked integer;
begin
  select count(*) into unlinked
  from public.quizzes
  where subject is not null
    and subject_id is null;
  if unlinked > 0 then
    raise exception 'spec-068: % quiz rows carry subject text without subject_id', unlinked;
  end if;
end $$;