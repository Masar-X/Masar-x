-- #528 — term-scoped subject overrides.
--
-- A student's subjects come from their cohort: the catalog filtered by the
-- level and semester on their profile. That is the right default and the wrong
-- rule, because a student also takes a summer course, retakes one subject, or
-- hides a subject that does not apply to them this term. Nothing recorded that,
-- so every surface inferred it from the attempts instead and disagreed.
--
-- This table stores the deviation, not a copy of the catalog: one row per
-- (student, subject, term) with an action of `add` or `hide`, and an optional
-- tag for the add. The term is part of the uniqueness key on purpose — without
-- it a hide leaks into the next term and a summer course reappears in the fall.
--
-- Access: RLS enabled AND forced, one policy per operation, each keyed on
-- user_id = auth.uid(). No anon access at all, not even select. Nothing on this
-- path is SECURITY DEFINER; the grants are revoked explicitly from public and
-- anon instead of relying on Postgres defaults, and rls-verify.sql fails the
-- build if either revoke goes missing.

create table if not exists public.student_subject_overrides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  -- Academic year the deviation applies to, as the starting calendar year of
  -- the academic year (2026 = 2026/2027). Not a date: a term is a label here.
  academic_year integer not null,
  semester integer not null,
  action text not null,
  -- Only meaningful for `add`: why the subject is outside the cohort catalog.
  tag text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint student_subject_overrides_action_check
    check (action in ('add', 'hide')),
  constraint student_subject_overrides_tag_check
    check (tag is null or tag in ('summer', 'elective', 'retake')),
  constraint student_subject_overrides_tag_action_check
    check (tag is null or action = 'add'),
  constraint student_subject_overrides_year_check
    check (academic_year between 2000 and 2100),
  constraint student_subject_overrides_semester_check
    check (semester between 1 and 3),
  -- One deviation per student, subject and term: the second insert for the same
  -- key is rejected rather than silently applied twice.
  constraint student_subject_overrides_user_subject_term_key
    unique (user_id, subject_id, academic_year, semester)
);

comment on table public.student_subject_overrides is
  'Term-scoped subject deviations (#528): add a subject outside the cohort catalog or hide a cohort subject for one term only.';

comment on column public.student_subject_overrides.academic_year is
  'Starting calendar year of the academic year the deviation applies to (2026 = 2026/2027).';

comment on column public.student_subject_overrides.tag is
  'Why an added subject is outside the cohort catalog: summer, elective or retake. Null for hides.';

alter table public.student_subject_overrides enable row level security;
alter table public.student_subject_overrides force row level security;

-- Explicit revokes: the baseline grants its anon privileges object by object
-- and has no ALTER DEFAULT PRIVILEGES, so this table would inherit nothing for
-- anon. The revoke is written anyway, and names both `public` and `anon`, so
-- the intended posture lives in the migration itself and a later default
-- privilege change cannot widen it silently.
--
-- service_role is deliberately not granted: the two service-role consumers on
-- main (api/admin/metrics, api/health/db) touch neither subjects nor this
-- table, and the subjects surfaces read as `authenticated`. Granting it would
-- add surplus privilege of the kind #532 exists to remove.
revoke all on table public.student_subject_overrides from public, anon;
grant select, insert, update, delete on table public.student_subject_overrides to authenticated;

create index if not exists student_subject_overrides_user_term_idx
  on public.student_subject_overrides (user_id, academic_year, semester);

create index if not exists student_subject_overrides_subject_idx
  on public.student_subject_overrides (subject_id);

drop policy if exists student_subject_overrides_select_own on public.student_subject_overrides;
create policy student_subject_overrides_select_own
  on public.student_subject_overrides
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists student_subject_overrides_insert_own on public.student_subject_overrides;
create policy student_subject_overrides_insert_own
  on public.student_subject_overrides
  for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists student_subject_overrides_update_own on public.student_subject_overrides;
create policy student_subject_overrides_update_own
  on public.student_subject_overrides
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists student_subject_overrides_delete_own on public.student_subject_overrides;
create policy student_subject_overrides_delete_own
  on public.student_subject_overrides
  for delete
  to authenticated
  using (user_id = auth.uid());

drop trigger if exists set_student_subject_overrides_updated_at on public.student_subject_overrides;
create trigger set_student_subject_overrides_updated_at
  before update on public.student_subject_overrides
  for each row
  execute function public.set_updated_at();
