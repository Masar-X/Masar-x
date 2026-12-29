-- Security follow-up (2026-12-21), issue #532: the two analytics helpers still
-- carry an explicit `anon` grant, and the redeem-code revoke never named `anon`.
--
-- Postgres grants EXECUTE on a new function to PUBLIC by default, and PUBLIC
-- reaches anon, so a revoke that names only `public` does not remove a grant
-- that names `anon` explicitly. Both directions have to be revoked: the
-- inherited PUBLIC grant AND any grant written straight to `anon`. The earlier
-- 20261216140733_revoke_public_execute_trw_redeem.sql revokes `public` on
-- trw_redeem_access_code and re-grants authenticated + service_role, but never
-- names `anon`, and the baseline names `anon` on that function
-- (20261031000000_baseline.sql:4633). 20261130120000 did revoke `anon` in the
-- repo chain, so a fresh replay is already clean on this function; this
-- migration re-asserts the revoke explicitly so every environment converges
-- to the same grant state regardless of which earlier revokes actually ran.
--
-- Same story for the analytics helpers, which the baseline grants to anon AND
-- authenticated (20261031000000_baseline.sql:4546-4555) and no migration since
-- has touched. They are invoker-rights, not SECURITY DEFINER, and
-- public.analytics has RLS enabled with no policy for anon, so a signed-out
-- call affects zero rows today — the only thing keeping them harmless is RLS
-- staying enabled on that table. Nothing in the app calls either helper as a
-- signed-in user either, so authenticated loses the grant too: postgres and
-- service_role (the scheduler / admin paths) are the only callers that remain.
--
-- No function in this file is called. Verification reads the catalog
-- (supabase/tests/rls-verify.sql block 3.14) on purpose: if a grant were still
-- live, a call would really execute.
--
-- Idempotent: REVOKE of a grant that was never made, and GRANT of a grant that
-- already exists, are both no-ops.

-- 1. Analytics helpers: delete-only functions, postgres + service_role only.
revoke execute on function public.delete_all_analytics() from public, anon, authenticated;
revoke execute on function public.delete_old_analytics() from public, anon, authenticated;

grant execute on function public.delete_all_analytics() to postgres, service_role;
grant execute on function public.delete_old_analytics() to postgres, service_role;

-- 2. Redeem-code RPC: name `anon` explicitly (PUBLIC alone is not the whole
--    story, see the header). Keep the signed-in grant 20261216140733 set.
revoke execute on function public.trw_redeem_access_code(p_code text) from public, anon;

grant execute on function public.trw_redeem_access_code(p_code text)
  to authenticated, service_role, postgres;
