-- Spec 071 (#465), phase 1: official course material vs student contributions.
--
-- One idempotent migration:
--   1. public.current_admin_role() / public.is_doctor_or_admin()   role predicates
--   2. summaries.source / verified_by / verified_at / term         provenance columns
--   3. summaries_source_guard                                      pins source + verification
--   4. summaries RLS                                               policies REPLACED (permissive
--                                                                  policies are OR'd, so adding
--                                                                  one would restrict nothing)
--   5. summaries_with_ratings                                      exposes source / term / subject_id
--
-- Owner gates encoded (spec 071 "Owner gates", recommended defaults):
--   D1 (c)  doctors AND admins may publish official material; student_admin may not
--   D2 (b)  official material is readable by signed-in users only, and only once approved
--   D3 (a)  term lives on summaries only; subject_lectures is deliberately not touched
--   D4      a doctor's upload is official on insert (a); an admin's upload waits for a
--           different doctor or admin (b)
--
-- Existing rows become source='community' through the column default, which is
-- truthful: everything on main today came through the student path. `term` stays
-- NULL on legacy rows on purpose — `year` is free text, so mapping it to an
-- archive key would invent history.

begin;

-- ---------------------------------------------------------------------------
-- 1. Role predicates
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER with an empty search_path so a policy can call it without
-- exposing public tables to a caller-controlled search_path.

create or replace function public.current_admin_role()
returns text
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce((
    select a.role
      from public.admins as a
     where a.user_id = auth.uid()
     limit 1
  ), '');
$function$;

revoke all on function public.current_admin_role() from public, anon;
grant execute on function public.current_admin_role() to authenticated, service_role;

-- D1: doctor or admin. student_admin is a moderator role, not a publisher.
create or replace function public.is_doctor_or_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select public.current_admin_role() in ('doctor', 'admin');
$function$;

revoke all on function public.is_doctor_or_admin() from public, anon;
grant execute on function public.is_doctor_or_admin() to authenticated, service_role;

-- The guard trigger runs as its caller (not SECURITY DEFINER — it must not gain
-- the owner's privileges on a table whose boundary is RLS). Reading the JWT
-- subject therefore goes through this definer helper, the same way a policy
-- expression resolves auth.uid() with the table owner's privileges.
create or replace function public.current_actor_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $function$
  select auth.uid();
$function$;

revoke all on function public.current_actor_id() from public, anon;
grant execute on function public.current_actor_id() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Columns
-- ---------------------------------------------------------------------------
alter table public.summaries
  add column if not exists source text not null default 'community',
  add column if not exists verified_by uuid references auth.users (id) on delete set null,
  add column if not exists verified_at timestamptz,
  add column if not exists term text;

do $constraints$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.summaries'::regclass
       and conname = 'summaries_source_check'
  ) then
    alter table public.summaries
      add constraint summaries_source_check check (source in ('official', 'community'));
  end if;

  -- Defence in depth: a community row never carries a verification stamp, even
  -- if a future writer bypasses the trigger. The reverse direction (an approved
  -- official row must be stamped) stays with the trigger: verified_by is
  -- ON DELETE SET NULL, so a constraint requiring it would block a user delete.
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.summaries'::regclass
       and conname = 'summaries_community_no_verification_check'
  ) then
    alter table public.summaries
      add constraint summaries_community_no_verification_check
      check (source <> 'community' or (verified_by is null and verified_at is null));
  end if;
end
$constraints$;

comment on column public.summaries.source is
  'official = published by a doctor/admin; community = student contribution (moderated via status).';
comment on column public.summaries.term is
  'Archive key for rows written from now on, e.g. 2026-fall. NULL = legacy/unspecified.';

-- The official segment filters one subject and orders by created_at.
create index if not exists summaries_official_subject_idx
  on public.summaries (subject, created_at desc)
  where source = 'official';

-- ---------------------------------------------------------------------------
-- 3. Source guard
--    A trigger, not a policy: narrowing UPDATE by policy would also block an
--    owner's legitimate edits of their own community row.
-- ---------------------------------------------------------------------------
create or replace function public.summaries_source_guard()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  is_system boolean := current_user in ('service_role', 'postgres', 'supabase_admin');
  actor_role text;
begin
  -- Server jobs and migrations keep working (same escape hatch as
  -- summaries_status_guard). API roles never take this branch.
  if is_system then
    return new;
  end if;

  actor_role := public.current_admin_role();

  if tg_op = 'INSERT' then
    if new.source = 'official' then
      if actor_role not in ('doctor', 'admin') then
        raise exception 'Only a doctor or admin can publish official material'
          using errcode = '42501';
      end if;

      if actor_role = 'doctor' then
        -- D4 (a): a doctor's own upload is official immediately.
        new.status := 'approved';
        new.verified_by := public.current_actor_id();
        new.verified_at := now();
      else
        -- D4 (b): an admin upload is official only after a different reviewer.
        new.status := 'pending';
        new.verified_by := null;
        new.verified_at := null;
      end if;
    else
      -- A community row never carries verification, whoever wrote it.
      new.verified_by := null;
      new.verified_at := null;
    end if;
    return new;
  end if;

  -- UPDATE ------------------------------------------------------------------
  -- Official text is faculty material: a moderator must not be able to rewrite
  -- it while the badge keeps saying a doctor approved it.
  if old.source = 'official' and actor_role not in ('doctor', 'admin') then
    raise exception 'Only a doctor or admin can edit official material'
      using errcode = '42501';
  end if;

  if new.source is distinct from old.source
     and actor_role not in ('doctor', 'admin') then
    raise exception 'Only a doctor or admin can change the material source'
      using errcode = '42501';
  end if;

  if (new.verified_by is distinct from old.verified_by
      or new.verified_at is distinct from old.verified_at)
     and actor_role not in ('doctor', 'admin') then
    raise exception 'Only a doctor or admin can set verification fields'
      using errcode = '42501';
  end if;

  if new.source = 'community' then
    new.verified_by := null;
    new.verified_at := null;
    if old.source = 'official' then
      -- Demotion returns the row to the moderation queue instead of publishing
      -- a student contribution as approved.
      new.status := 'pending';
    end if;
    return new;
  end if;

  if old.source is distinct from 'official' then
    -- Promotion of a community row to official: same rule as an official insert.
    if actor_role = 'doctor' then
      new.status := 'approved';
      new.verified_by := public.current_actor_id();
      new.verified_at := now();
    else
      new.status := 'pending';
      new.verified_by := null;
      new.verified_at := null;
    end if;
    return new;
  end if;

  -- An existing official row that stays official.
  if new.status = 'approved' and old.status is distinct from 'approved' then
    if old.user_id = public.current_actor_id() then
      raise exception 'An official submission needs a different reviewer'
        using errcode = '42501';
    end if;
    new.verified_by := public.current_actor_id();
    new.verified_at := now();
  elsif new.status is distinct from 'approved' then
    new.verified_by := null;
    new.verified_at := null;
  else
    -- Content edit on an approved official row: the stamp is history, not
    -- client-writable data.
    new.verified_by := old.verified_by;
    new.verified_at := old.verified_at;
  end if;

  return new;
end;
$function$;

revoke all on function public.summaries_source_guard() from public;

drop trigger if exists summaries_source_guard on public.summaries;
create trigger summaries_source_guard
  before insert or update on public.summaries
  for each row execute function public.summaries_source_guard();

-- ---------------------------------------------------------------------------
-- 4. RLS
--    summaries_select_own_or_admin, _update_own_or_admin and _delete_own_or_admin
--    stay exactly as ws5_db_batch left them: they are what lets an author see
--    their own pending row and what lets a doctor/admin work the review queue.
-- ---------------------------------------------------------------------------

-- Read: community stays public exactly as today; official requires a session
-- (D2 b) and is only readable once approved.
drop policy if exists "Anyone can view approved summaries" on public.summaries;
drop policy if exists "Anyone can view approved community summaries" on public.summaries;
create policy "Anyone can view approved community summaries" on public.summaries
  as permissive for select to public
  using (status = 'approved' and source = 'community');

drop policy if exists "Signed-in users can view official summaries" on public.summaries;
create policy "Signed-in users can view official summaries" on public.summaries
  as permissive for select to authenticated
  using (status = 'approved' and source = 'official');

-- Insert: the source decides who may write it.
drop policy if exists summaries_insert_authenticated on public.summaries;
drop policy if exists summaries_insert_scoped on public.summaries;
create policy summaries_insert_scoped on public.summaries
  as permissive for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (source = 'community' or (select public.is_doctor_or_admin()))
  );

-- ---------------------------------------------------------------------------
-- 5. View
--    CREATE OR REPLACE VIEW can only append columns, so the new ones go last
--    (the spec's listing order is not achievable without a DROP). Keeping
--    security_invoker=on means RLS still applies through the view, so anon
--    reads community rows only. Existing grants survive the replace.
-- ---------------------------------------------------------------------------
create or replace view public.summaries_with_ratings with (security_invoker = on) as
select s.id,
       s.title,
       s.subject,
       s.year,
       s.department,
       s.content,
       s.pdf_url,
       s.contributor_name,
       s.status,
       s.created_at,
       s.updated_at,
       s.user_id,
       coalesce(avg(r.rating), 0::numeric)::numeric(3, 2) as avg_rating,
       count(r.id) as reviews_count,
       s.source,
       s.term,
       s.subject_id
  from public.summaries as s
  left join public.reviews as r on s.id = r.summary_id
 group by s.id;

commit;
