import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { logger } from "@/lib/logger";
import { timingSafeBearerMatches } from "@/lib/timing-safe-bearer";
import { isLocalHost } from "@/lib/desktop-host";

export const dynamic = "force-dynamic";

// P1-8 hardening (audit 2026-09-18): the probe used to be fully open, letting
// anyone enumerate DB reachability/latency and hold the pool with requests.
// Same contract as /api/mcp: fail-closed in production without a secret.
let healthSecretWarned = false;

// spec 040: exported for unit tests — behavior unchanged apart from the
// loopback gate + constant-time bearer comparison (security-hardening audit).
export function isAuthorized(request: Request): boolean {
  const secret = process.env.HEALTH_CHECK_SECRET;
  if (!secret && process.env.NODE_ENV === "production") {
    if (!healthSecretWarned) {
      healthSecretWarned = true;
      logger.error(
        "[health/db] HEALTH_CHECK_SECRET is not set in production; /api/health/db returns 403 until configured. " +
          "Set it in the Vercel project env to enable uptime probes.",
      );
    }
    return false;
  }
  // Secret-less access is open ONLY when the server is loopback bound — the
  // desktop spawn (MASARX_DESKTOP_LOOPBACK=1) or a request whose Host header
  // resolves to a loopback address (next dev on localhost). A non-production
  // deployment on a public host without a secret is now CLOSED (was: open on
  // NODE_ENV alone) — it previously exposed DB error fields + latency to
  // anyone holding the URL (security-hardening audit).
  if (!secret) {
    const host = request.headers.get("host") ?? new URL(request.url).host;
    const loopbackBound =
      process.env.MASARX_DESKTOP_LOOPBACK === "1" || isLocalHost(host);
    return loopbackBound;
  }
  // Security-hardening audit: plain `===` became a constant-time comparison.
  return timingSafeBearerMatches(request.headers.get("authorization"), secret);
}

/**
 * Database connectivity check. Migrated from pg + Drizzle (`SELECT 1`)
 * to a Supabase JS service-role round-trip. The latency is now measured
 * over HTTPS/PostgREST, not raw TCP, so it's a "supabase api reachable"
 * probe rather than a pure DB ping — documented in the response.
 */
export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const start = Date.now();
  try {
    const admin = getSupabaseAdmin();

    // Minimal query that touches the database through the PostgREST layer.
    // `head: true` returns no rows but still validates auth + connectivity.
    const { error } = await admin
      .from("profiles")
      .select("id", { head: true })
      .limit(1);

    const duration = Date.now() - start;

    if (error) {
      return NextResponse.json(
        {
          status: "unhealthy",
          database: "disconnected",
          error: error.message,
          code: error.code,
          latency: `${duration}ms`,
          probe: "supabase-rest",
          timestamp: new Date().toISOString(),
        },
        { status: 500 },
      );
    }

    return NextResponse.json({
      status: "healthy",
      database: "connected",
      latency: `${duration}ms`,
      probe: "supabase-rest",
      timestamp: new Date().toISOString(),
    });
  } catch (error: unknown) {
    const duration = Date.now() - start;
    const message = error instanceof Error ? error.message : String(error);
    logger.error("[health/db] Connectivity check failed", error);

    return NextResponse.json(
      {
        status: "unhealthy",
        database: "disconnected",
        error: message,
        latency: `${duration}ms`,
        probe: "supabase-rest",
        timestamp: new Date().toISOString(),
      },
      { status: 500 },
    );
  }
}
