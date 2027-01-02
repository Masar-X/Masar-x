-- #554 — schema migration tracking ledger and service-role status RPC.
--
-- Migrations live in supabase/migrations/ as YYYYMMDDHHMMSS_<name>.sql and are
-- applied to deployed Supabase projects outside CI. Without a machine-readable
-- comparison between the repo's latest migration and the deployed database, a
-- feature can merge, pass CI, and deploy to Vercel while its SQL objects do
-- not exist in production.
--
-- This migration adds two strictly service_role-only objects:
--   1. public.schema_migrations — repo-owned ledger for hand-applied SQL
--      Editor deploys (and vanilla Postgres replays like CI db-verify).
--   2. public.get_latest_applied_migration() — SECURITY DEFINER helper that
--      returns the highest recorded version across public.schema_migrations
--      and Supabase's native supabase_migrations.schema_migrations ledger
--      (populated automatically by Supabase MCP apply_migration and CLI push).
--
-- Access posture: RLS enabled AND forced on public.schema_migrations with zero
-- client policies; all privileges on both the table and the function are
-- explicitly revoked from PUBLIC, anon, and authenticated, and granted only to
-- service_role. Verified by supabase/tests/rls-verify.sql Section 6 and 3.13.

create table if not exists public.schema_migrations (
  version text primary key,
  name text not null,
  applied_at timestamptz not null default now(),
  constraint schema_migrations_version_format
    check (version ~ '^[0-9]{14}$'),
  constraint schema_migrations_name_nonempty
    check (char_length(trim(name)) > 0)
);

comment on table public.schema_migrations is
  'Explicitly recorded applied schema migrations (#554). Complements Supabase''s native supabase_migrations.schema_migrations ledger for hand-applied deploys and vanilla Postgres replays; service_role-only.';

comment on column public.schema_migrations.version is
  '14-digit UTC timestamp prefix (YYYYMMDDHHMMSS) from supabase/migrations/<version>_<name>.sql.';

comment on column public.schema_migrations.name is
  'Migration slug (filename without the timestamp prefix and .sql extension), matching supabase_migrations.schema_migrations.name.';

alter table public.schema_migrations enable row level security;
alter table public.schema_migrations force row level security;

revoke all on table public.schema_migrations from public, anon, authenticated;
grant select, insert, update on table public.schema_migrations to service_role;

-- Seed this migration itself so both fresh replays (CI db-verify) and an owner
-- applying this file immediately record the tracking baseline.
insert into public.schema_migrations (version, name)
values ('20261231000100', 'schema_migrations_tracking')
on conflict (version) do nothing;

create or replace function public.get_latest_applied_migration()
returns table (
  version text,
  name text,
  source text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_pub_version text;
  v_pub_name    text;
  v_sup_version text;
  v_sup_name    text;
begin
  -- 1. Repo-owned tracking table (always present after this migration).
  select sm.version, sm.name
    into v_pub_version, v_pub_name
    from public.schema_migrations sm
   order by sm.version desc
   limit 1;

  -- 2. Supabase's native migration ledger (present on managed Supabase
  --    projects and `supabase db reset`; absent on vanilla postgres:17).
  --    Guarded so missing schema/table/column or restricted privileges degrade
  --    cleanly to public.schema_migrations without breaking /api/health/db.
  begin
    if pg_catalog.to_regclass('supabase_migrations.schema_migrations') is not null then
      begin
        execute $q$
          select m.version::text, coalesce(m.name::text, '')
            from supabase_migrations.schema_migrations m
           where m.version::text ~ '^[0-9]{14}$'
           order by m.version::text desc
           limit 1
        $q$
        into v_sup_version, v_sup_name;
      exception
        when undefined_column then
          execute $q$
            select m.version::text, ''::text
              from supabase_migrations.schema_migrations m
             where m.version::text ~ '^[0-9]{14}$'
             order by m.version::text desc
             limit 1
          $q$
          into v_sup_version, v_sup_name;
      end;
    end if;
  exception
    when insufficient_privilege or undefined_table or invalid_schema_name then
      v_sup_version := null;
      v_sup_name := null;
  end;

  -- Pick the highest version across both ledgers. On a tie, prefer
  -- public.schema_migrations (explicitly recorded with the repo slug).
  if v_pub_version is not null and (v_sup_version is null or v_pub_version >= v_sup_version) then
    return query select v_pub_version, v_pub_name, 'public.schema_migrations'::text;
  elsif v_sup_version is not null then
    return query select v_sup_version, v_sup_name, 'supabase_migrations.schema_migrations'::text;
  end if;
end;
$function$;

comment on function public.get_latest_applied_migration() is
  'Returns the highest applied migration version across public.schema_migrations and supabase_migrations.schema_migrations (#554). SECURITY DEFINER; executable by service_role only.';

-- Rule 4 (supabase/migrations/README.md) & rls-verify.sql 3.13: revoke default
-- PUBLIC execute plus explicit anon/authenticated revokes; service_role only.
revoke all on function public.get_latest_applied_migration() from public, anon, authenticated;
grant execute on function public.get_latest_applied_migration() to service_role;
