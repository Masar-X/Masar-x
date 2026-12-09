-- Spec pilot (#456): two events, so the Dec 15 pilot (#455) is decided by
-- numbers instead of memory.
--
-- Records exactly two rows per student, no page views and no clicks:
--   signup               written by a trigger on auth.users when the account is
--                        created, carrying the survey link/group it came from
--   first_exam_completed written by a trigger on quiz_attempts the first time an
--                        attempt of that student is finished, carrying the quiz id
--
-- The table is written only by SECURITY DEFINER trigger functions and read only
-- by public.pilot_funnel(): clients get no grants and no policies, so nobody can
-- forge a row or read another student's. The metric is one query,
--   select * from public.pilot_funnel('2026-12-08', '2026-12-16');
--
-- Lean-analytics note (owner directive 2026-10-21, apps/web/src/lib/analytics.ts):
-- per-event Postgres rows were removed on purpose. This is the narrow exception
-- the pilot needs — two events, once per student, for one week — not a return to
-- event tracking.

create table if not exists public.pilot_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  event text not null check (event in ('signup', 'first_exam_completed')),
  -- Which survey link / WhatsApp group the student arrived from. Null when the
  -- student signed up without one (a direct visit, or a Google signup, which
  -- cannot carry signup metadata).
  source text check (source is null or length(source) <= 64),
  exam_id uuid,
  created_at timestamptz not null default now(),
  -- One signup row and at most one first_exam_completed row per student. This is
  -- what makes both events idempotent: a second finish of the same attempt, or a
  -- retried signup, inserts nothing.
  constraint pilot_events_once_per_student unique (user_id, event)
);

comment on table public.pilot_events is
  'Pilot instrumentation (#456): one signup row and at most one first_exam_completed row per student.';

alter table public.pilot_events enable row level security;

-- No policies on purpose: writes come from the SECURITY DEFINER trigger
-- functions below, reads from public.pilot_funnel(). Nothing reaches this table
-- from a client, so there is no row to forge and no row to read.
revoke all on public.pilot_events from anon, authenticated;

create index if not exists pilot_events_event_created_at_idx
  on public.pilot_events (event, created_at);

-- 1) signup ------------------------------------------------------------------
create or replace function public.record_pilot_signup()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_source text;
begin
  v_source := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'pilot_source', '')), '');
  if v_source is not null then
    -- Mirrors apps/web/src/lib/pilot.ts; the client's rule is not trusted.
    v_source := left(lower(v_source), 64);
    if v_source !~ '^[a-z0-9][a-z0-9._-]*$' then
      v_source := null;
    end if;
  end if;

  insert into public.pilot_events (user_id, event, source, created_at)
  values (new.id, 'signup', v_source, coalesce(new.created_at, now()))
  on conflict (user_id, event) do nothing;

  return new;
end;
$function$;

drop trigger if exists trg_pilot_signup on auth.users;
create trigger trg_pilot_signup
  after insert on auth.users
  for each row
  execute function public.record_pilot_signup();

-- 2) first exam completed ----------------------------------------------------
create or replace function public.record_first_exam_completed()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if new.user_id is null or new.finished_at is null then
    return new;
  end if;

  insert into public.pilot_events (user_id, event, exam_id, created_at)
  values (new.user_id, 'first_exam_completed', new.quiz_id, new.finished_at)
  on conflict (user_id, event) do nothing;

  return new;
end;
$function$;

-- An attempt created already finished (import/backfill) and the normal
-- NULL -> NOT NULL transition through finish_quiz_attempt.
drop trigger if exists trg_pilot_first_exam_insert on public.quiz_attempts;
create trigger trg_pilot_first_exam_insert
  after insert on public.quiz_attempts
  for each row
  when (new.user_id is not null and new.finished_at is not null)
  execute function public.record_first_exam_completed();

drop trigger if exists trg_pilot_first_exam_update on public.quiz_attempts;
create trigger trg_pilot_first_exam_update
  after update on public.quiz_attempts
  for each row
  when (old.finished_at is null and new.finished_at is not null and new.user_id is not null)
  execute function public.record_first_exam_completed();

-- 3) the pilot metric --------------------------------------------------------
-- registered          accounts created in [p_from, p_to)
-- registered_with_source  of those, how many carried a survey source
-- solved_in_window    of those, how many finished an exam within p_window of signing up
-- share_solved        solved_in_window / registered, in percent (null when nobody registered)
create or replace function public.pilot_funnel(
  p_from timestamptz,
  p_to timestamptz,
  p_window interval default interval '7 days'
)
returns table (
  registered bigint,
  registered_with_source bigint,
  solved_in_window bigint,
  share_solved numeric
)
language sql
security definer
set search_path to 'public'
stable
as $function$
  with reg as (
    select e.user_id, e.created_at as registered_at, e.source
    from public.pilot_events e
    where e.event = 'signup'
      and e.created_at >= p_from
      and e.created_at < p_to
  ),
  first_exam as (
    select e.user_id, min(e.created_at) as solved_at
    from public.pilot_events e
    where e.event = 'first_exam_completed'
    group by e.user_id
  ),
  joined as (
    select r.user_id,
           r.source,
           f.solved_at,
           coalesce(
             f.solved_at is not null and f.solved_at < r.registered_at + p_window,
             false
           ) as solved_in_window
    from reg r
    left join first_exam f on f.user_id = r.user_id
  )
  select
    count(*) as registered,
    count(*) filter (where source is not null) as registered_with_source,
    count(*) filter (where solved_in_window) as solved_in_window,
    case
      when count(*) = 0 then null
      else round(100.0 * count(*) filter (where solved_in_window) / count(*), 1)
    end as share_solved
  from joined;
$function$;

revoke all on function public.pilot_funnel(timestamptz, timestamptz, interval)
  from public, anon, authenticated;
grant execute on function public.pilot_funnel(timestamptz, timestamptz, interval)
  to service_role;
