-- Security follow-up (2026-12-16), after the migration that revoked PUBLIC on
-- trw_redeem_access_code: the same default-EXECUTE posture is still open on the
-- SECURITY DEFINER helpers, because the baseline revokes PUBLIC and then grants
-- EXECUTE to anon explicitly (20261031000000_baseline.sql:4513-4600).
--
-- Postgres grants EXECUTE on a new function to PUBLIC by default. A revoke that
-- names only `anon` leaves that inherited grant in place, so a revoke has to
-- name `public` as well. These four are the SECURITY DEFINER functions in schema
-- public that a signed-out caller can still reach at the end of the chain, and
-- none of them is meant to be called while signed out:
--
--   admin_migrate_student_semesters - admin dashboard RPC (SemesterAdminControl);
--     the body raises 'unauthorized' unless is_admin()
--   is_admin, is_trw_member, is_trw_member_for_category - policy helpers, only
--     referenced from policies that are TO authenticated; no TO anon policy
--     calls them, so anon never needs EXECUTE
--
-- authenticated, service_role and postgres keep their grants, so no signed-in
-- caller changes behaviour. Idempotent: each revoke is a no-op where the grant
-- was never made.
revoke all on function public.admin_migrate_student_semesters(integer, boolean) from public, anon;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.is_trw_member() from public, anon;
revoke all on function public.is_trw_member_for_category(uuid) from public, anon;
