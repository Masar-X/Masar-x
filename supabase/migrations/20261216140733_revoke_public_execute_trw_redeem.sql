-- Security follow-up (2026-12-16) to 20261130120000_trw_redeem_rate_limit:
-- that migration revoked EXECUTE from anon only, but on CORE the function also
-- carried the default PUBLIC grant (`=X/postgres` in proacl), so anon kept
-- EXECUTE through inheritance. Revoke PUBLIC and re-assert the intended
-- grants. Idempotent: a no-op where PUBLIC was already revoked (MASNU-X).
REVOKE EXECUTE ON FUNCTION public.trw_redeem_access_code(p_code text) FROM public;
GRANT EXECUTE ON FUNCTION public.trw_redeem_access_code(p_code text) TO authenticated, service_role;
