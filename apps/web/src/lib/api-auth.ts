/**
 * Shared API-route guards (spec 004 AI routes).
 *
 * The two AI endpoints previously hand-rolled identical auth and
 * rate-limit responses with drifting payload shapes. These helpers own
 * that contract in one place: same 401 body, same 429 body + Retry-After
 * header, and a uniform 400 shape for zod-validated request bodies.
 */

import { NextResponse } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { isAdminRole, type AdminRole } from '@/lib/auth/roles';
import { logger } from '@/lib/logger';

type ApiAuthResult = { user: User } | { response: NextResponse };

/**
 * T021: Authenticate the caller via getUser() (JWT verification).
 * Returns `{ user }` on success or `{ response }` carrying a ready-to-
 * return 401. Discriminate with `'user' in result`.
 */
export async function requireAuthenticatedUser(): Promise<ApiAuthResult> {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      response: NextResponse.json(
        { error: 'Unauthorized', message: 'Valid authentication required' },
        { status: 401 }
      ),
    };
  }

  return { user };
}

/** T022: uniform 429 (10 req/min per user) with a Retry-After header.
 *  retryAfter is always set on the denial path; the 60s fallback matches
 *  the per-minute window for defensive parity with the optional type. */
export function tooManyRequestsResponse(retryAfter: number | undefined): NextResponse {
  const waitSeconds = retryAfter ?? 60;
  return NextResponse.json(
    {
      error: 'Too Many Requests',
      message: `Rate limit exceeded. Try again in ${waitSeconds} seconds.`,
      retryAfter: waitSeconds,
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(waitSeconds),
      },
    }
  );
}

/** Uniform 400 for zod-validated request bodies. */
export function invalidRequestBody(message: string): NextResponse {
  return NextResponse.json(
    { error: 'Invalid request body', message },
    { status: 400 }
  );
}

/** Uniform 403 for insufficient privileges. */
export function forbiddenResponse(): NextResponse {
  return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
}

// ---------------------------------------------------------------------------
// Centralized admin gating (security-hardening audit).
//
// Before this section the codebase carried TWO different definitions of
// "admin": content.ts trusted app_metadata.role only, proxy.ts trusted
// app_metadata.role with an admins-table fallback, and /api/admin/metrics
// trusted the admins table only. `resolveAdminRole` is the single policy:
// an authenticated user is an admin when app_metadata.role is an admin role
// OR an `admins` row grants them one. app_metadata is server-managed (users
// cannot self-write it), so the metadata shortcut is safe; the table query
// FAILS CLOSED on error (a DB hiccup never grants admin).
// ---------------------------------------------------------------------------

/** Admin role carried in server-managed app_metadata, or null. */
export function appMetadataAdminRole(user: User): AdminRole | null {
  const role = user.app_metadata?.role;
  return isAdminRole(role) ? role : null;
}

/**
 * Read the caller's admin role from the `admins` table via the cookie
 * client. Returns null for missing row, non-admin role, or query error
 * (fail closed).
 */
export async function readAdminRole(userId: string): Promise<AdminRole | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('admins')
      .select('role')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      logger.warn('[api-auth] admins lookup failed — failing closed', {
        code: error.code,
      });
      return null;
    }
    return data && isAdminRole(data.role) ? data.role : null;
  } catch (err: unknown) {
    // Any failure (bad client, transport error) NEVER grants admin.
    logger.warn('[api-auth] admins lookup threw — failing closed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

/**
 * The one admin policy: app_metadata role first (zero extra round-trip when
 * it hits), then the admins-table row. Returns null when neither grants a
 * role.
 */
export async function resolveAdminRole(user: User): Promise<AdminRole | null> {
  return appMetadataAdminRole(user) ?? (await readAdminRole(user.id));
}

/**
 * Authenticated-and-admin guard for privileged API routes:
 * 401 via `requireAuthenticatedUser()` for missing/invalid session, 403
 * when the verified session does not resolve to an admin role.
 */
export async function requireAdminUser(): Promise<
  { user: User; role: AdminRole } | { response: NextResponse }
> {
  const auth = await requireAuthenticatedUser();
  if (!('user' in auth)) return auth;
  const role = await resolveAdminRole(auth.user);
  if (!role) return { response: forbiddenResponse() };
  return { user: auth.user, role };
}
