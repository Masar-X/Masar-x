-- #529 — one derived definition of a student's effective subject list.
--
-- The effective list for a student and a term is the cohort catalog (the
-- subjects whose level and semester match the student's profile, plus the
-- rows that carry no level or semester) plus the term's `add` overrides minus
-- the term's `hide` overrides. It used to be recomputed by whichever surface
-- needed it, and the surfaces disagreed: the profile's My numbers tile counted
-- every attempt the student had ever made against a term catalog and read
-- "5 of 3".
--
-- A view cannot take the term as a parameter, and the term is what makes an
-- override term-scoped, so the definition is a SECURITY INVOKER function
-- (the issue allows exactly that) rather than a view. Invoker, not definer:
-- every read runs with the caller's own privileges, so RLS on profiles,
-- subjects and student_subject_overrides still applies, and the function can
-- only ever return rows for the caller (auth.uid()) — not for a user id passed
-- in. The explicit revokes match the override table's.
--
-- Consumers read this and nothing else derives the list:
--   apps/web/src/hooks/useEffectiveSubjects.ts  (dashboard, subjects page,
--   the profile My numbers tile).

create or replace function public.student_effective_subjects(
  p_academic_year integer,
  p_semester integer
)
returns table (
  subject_id uuid,
  name text,
  name_en text,
  show_on_home boolean,
  source text,
  tag text
)
language sql
stable
security invoker
set search_path to 'public'
as $function$
  with me as (
    select p.id, p.level
      from public.profiles p
     where p.id = auth.uid()
  ),
  term as (
    -- A term is a declared year and a semester in range; anything else returns
    -- no rows rather than the student's cohort for an unnamed term.
    select p_academic_year as academic_year, p_semester as semester
     where p_academic_year between 2000 and 2100
       and p_semester between 1 and 3
  ),
  cohort as (
    select s.id as subject_id, s.name, s.name_en, s.show_on_home,
           'cohort'::text as source, null::text as tag
      from public.subjects s
      cross join me
      cross join term
     where (s.level = me.level or s.level is null)
       and (s.semester = term.semester or s.semester is null)
  ),
  added as (
    select s.id as subject_id, s.name, s.name_en, s.show_on_home,
           'added'::text as source, o.tag
      from public.student_subject_overrides o
      join public.subjects s on s.id = o.subject_id
      cross join term
     where o.user_id = auth.uid()
       and o.action = 'add'
       and o.academic_year = term.academic_year
       and o.semester = term.semester
  ),
  hidden as (
    select o.subject_id
      from public.student_subject_overrides o
      cross join term
     where o.user_id = auth.uid()
       and o.action = 'hide'
       and o.academic_year = term.academic_year
       and o.semester = term.semester
  )
  select c.subject_id, c.name, c.name_en, c.show_on_home, c.source, c.tag
    from cohort c
   where not exists (select 1 from hidden h where h.subject_id = c.subject_id)
  union all
  -- A subject the student both has in the cohort and added by hand stays one
  -- row: the cohort row wins, so the list never doubles a subject.
  select a.subject_id, a.name, a.name_en, a.show_on_home, a.source, a.tag
    from added a
   where not exists (select 1 from hidden h where h.subject_id = a.subject_id)
     and not exists (select 1 from cohort c where c.subject_id = a.subject_id)
$function$;

comment on function public.student_effective_subjects(integer, integer) is
  'The effective subject list for the caller and one term (#529): cohort defaults + term adds - term hides. SECURITY INVOKER; reads only auth.uid().';

-- Same posture as the override table: no anon access, signed-in callers keep it.
revoke all on function public.student_effective_subjects(integer, integer) from public, anon;
grant execute on function public.student_effective_subjects(integer, integer) to authenticated;
