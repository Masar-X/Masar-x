-- Security hardening (10-agent audit 2026-11-30, SEC-3):
-- trw_redeem_access_code is SECURITY DEFINER and EXECUTE-granted to anon
-- (baseline.sql grants block) while validating guessable human-format
-- codes with NO rate limit — an authenticated user can brute-force the
-- code space at RPC speed. Its sibling redeem_system_access_code already
-- throttles (20 attempts/hour/user, fail-open); this brings the TRW
-- redemption path to the same posture (10 attempts/hour/user) and drops
-- the dead anon grant (the function self-guards auth.uid() — anon can
-- never redeem, so the grant is pure attack surface).
--
-- The function body is 1:1 the 20261109211708 fix (atomic increment +
-- auto-deactivation), with the check_rate_limit block inserted right
-- after the authentication guard.
--
-- APPLICATION: prod apply is owner-run via Supabase MCP (edge/RPC
-- surface convention) — CREATE OR REPLACE preserves existing ACLs, so
-- only the anon REVOKE is needed alongside the body swap.

CREATE OR REPLACE FUNCTION public.trw_redeem_access_code(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_code        public.trw_access_codes%ROWTYPE;
  v_plan        public.trw_plan_definitions%ROWTYPE;
  v_user_id     UUID := auth.uid();
  v_expires_at  TIMESTAMPTZ;
  v_membership  public.trw_memberships%ROWTYPE;
BEGIN
  -- Guard: must be authenticated
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  -- Best-effort per-user throttle (fail-open like every other
  -- check_rate_limit call site): 10 attempts / hour / user.
  BEGIN
    IF public.check_rate_limit(v_user_id::text, 'trw_access_code_redeem', 10, 60) IS FALSE THEN
      RETURN jsonb_build_object('success', false, 'error', 'rate_limited');
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  -- Lock + fetch the code atomically
  SELECT * INTO v_code
  FROM public.trw_access_codes
  WHERE code = p_code
    AND is_active = true
    AND (expires_at IS NULL OR expires_at > now())
    AND used_count < max_uses
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_or_expired_code');
  END IF;

  -- Check for duplicate redemption
  IF EXISTS (
    SELECT 1 FROM public.trw_access_code_redemptions
    WHERE code_id = v_code.id AND user_id = v_user_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_redeemed');
  END IF;

  -- Compute membership expiry
  v_expires_at := CASE
    WHEN v_code.membership_duration_days IS NOT NULL
      THEN now() + (v_code.membership_duration_days || ' days')::INTERVAL
    ELSE NULL  -- Permanent
  END;

  -- Fetch plan
  SELECT * INTO v_plan FROM public.trw_plan_definitions WHERE id = v_code.plan_id;

  -- Upsert membership
  INSERT INTO public.trw_memberships (user_id, plan_id, granted_by, expires_at, notes)
  VALUES (v_user_id, v_code.plan_id, NULL, v_expires_at, 'Redeemed via code: ' || p_code)
  ON CONFLICT (user_id, plan_id) DO UPDATE
    SET expires_at = EXCLUDED.expires_at,
        revoked_at = NULL,
        granted_at = now(),
        notes      = EXCLUDED.notes
  RETURNING * INTO v_membership;

  -- Record redemption
  INSERT INTO public.trw_access_code_redemptions (code_id, user_id, membership_id)
  VALUES (v_code.id, v_user_id, v_membership.id);

  -- Increment usage and auto-deactivate at exhaustion ATOMICALLY (one
  -- statement — the no_exhausted_active CHECK evaluates the combined row,
  -- so the final redemption succeeds instead of erroring).
  UPDATE public.trw_access_codes
     SET used_count = used_count + 1,
         is_active = is_active AND (used_count + 1 < max_uses)
   WHERE id = v_code.id;

  -- Write audit log
  INSERT INTO public.trw_membership_audit_log
    (membership_id, user_id, actor_id, action, plan_slug, notes)
  VALUES
    (v_membership.id, v_user_id, NULL, 'granted', v_plan.slug, 'Code redemption');

  RETURN jsonb_build_object(
    'success',    true,
    'plan_slug',  v_plan.slug,
    'expires_at', v_expires_at
  );
END;
$function$
;

-- Drop the dead anon grant: the function self-guards auth.uid(), so anon
-- callers can never succeed — the grant only offered a brute-force entry
-- point. authenticated/postgres/service_role grants (baseline) are
-- preserved by CREATE OR REPLACE.
REVOKE EXECUTE ON FUNCTION public.trw_redeem_access_code(p_code text) FROM anon;
