import { NextResponse } from 'next/server';
import { syncUserProfile } from '@/actions/auth';
import { requireAuthenticatedUser, tooManyRequestsResponse } from '@/lib/api-auth';
import { checkRateLimit, AUTH_SYNC_RATE_LIMIT } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';

export const runtime = 'nodejs'; // Ensure we use Node.js runtime for full DB support

/**
 * Endpoint to trigger profile sync after login.
 * This can be called from client-side after successful auth.
 *
 * NOTE: This route does NOT use DATABASE_URL directly — it goes through
 * Supabase JS client. The previous DATABASE_URL pre-check was a leftover
 * from an old Drizzle/pg implementation and incorrectly returned 503.
 *
 * Security-hardening audit: unauthenticated calls used to fall through to
 * syncUserProfile()'s 'Not authenticated' failure and surface as a 500 with
 * a `detail` field, and the route was unthrottled (each call = service-role
 * round trip + layout-wide revalidatePath). It now authenticates first (401
 * via the shared guard), rate-limits the verified user (6 req/min — the
 * AUTH_SYNC core config), and only carries a `detail` in development.
 */
export async function POST() {
  try {
    // 1. Authenticate (JWT verification) — 401 instead of the old 500+detail.
    const auth = await requireAuthenticatedUser();
    if (!('user' in auth)) return auth.response;
    const { user } = auth;

    // 2. Rate-limit the verified caller before the DB round trips.
    const rateLimitResult = await checkRateLimit(
      `${AUTH_SYNC_RATE_LIMIT.keyPrefix}${user.id}`,
      AUTH_SYNC_RATE_LIMIT,
    );
    if (!rateLimitResult.allowed) {
      return tooManyRequestsResponse(rateLimitResult.retryAfter);
    }

    const result = await syncUserProfile();

    if (result.success) {
      return NextResponse.json({ success: true });
    }
    logger.error('[api/auth/sync] Sync failed:', result.error);
    return NextResponse.json(
      {
        error: 'Synchronization failed',
        // detail rides only in development — never leak internals in prod.
        detail:
          process.env.NODE_ENV === 'development' ? result.error : undefined,
        timestamp: new Date().toISOString(),
      },
      { status: 500 },
    );
  } catch (error: unknown) {
    logger.error('[api/auth/sync] Unexpected route error:', error);
    return NextResponse.json(
      {
        error: 'Internal server error',
        detail:
          process.env.NODE_ENV === 'development'
            ? error instanceof Error
              ? error.message
              : String(error)
            : undefined,
        timestamp: new Date().toISOString(),
      },
      { status: 500 },
    );
  }
}
