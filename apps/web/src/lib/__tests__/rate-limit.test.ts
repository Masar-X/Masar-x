import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AI_CHAT_RATE_LIMIT,
  AUTH_SYNC_RATE_LIMIT,
  checkAIChatRateLimit,
  checkRateLimit,
  recordAIChatRequest,
  supabaseBackendInCooldown,
  sweepRateLimit,
} from "../rate-limit";

// Security-hardening audit: the exported API is async (API routes await it).
// No durable-store env vars are set by default → the in-memory projection is
// the synchronous decision layer; the Upstash paths are driven by stubbed env
// vars + mocked global fetch below. Each test uses a unique key suffix because
// the module-level projection Maps persist across tests in the same file.
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2025-06-01T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
  fetchMock.mockReset();
  vi.unstubAllEnvs();
});

const fetchMock = vi.fn<typeof globalThis.fetch>();

describe("checkAIChatRateLimit (in-memory backend)", () => {
  it("allows requests under the configured maximum and reports remaining", async () => {
    const user = `u-allow-${Math.random()}`;
    const first = await checkAIChatRateLimit(user);
    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(AI_CHAT_RATE_LIMIT.maxRequests - 1);
  });

  it("blocks after maxRequests inside the window with a retryAfter", async () => {
    const user = `u-block-${Math.random()}`;
    for (let i = 0; i < AI_CHAT_RATE_LIMIT.maxRequests; i++) {
      expect((await checkAIChatRateLimit(user)).allowed).toBe(true);
    }
    const blocked = await checkAIChatRateLimit(user);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfter).toBeGreaterThan(0);
    expect(blocked.remaining).toBe(0);
    expect(blocked.resetTime).toBeGreaterThan(Date.now());
  });

  it("unblocks once the sliding window passes (61s)", async () => {
    const user = `u-window-${Math.random()}`;
    for (let i = 0; i < AI_CHAT_RATE_LIMIT.maxRequests; i++) {
      await checkAIChatRateLimit(user);
    }
    expect((await checkAIChatRateLimit(user)).allowed).toBe(false);

    vi.advanceTimersByTime(AI_CHAT_RATE_LIMIT.windowMs + 1_000);
    expect((await checkAIChatRateLimit(user)).allowed).toBe(true);
  });

  it("slides per-request: old timestamps expire individually", async () => {
    const user = `u-slide-${Math.random()}`;
    // 9 requests at t0
    for (let i = 0; i < AI_CHAT_RATE_LIMIT.maxRequests - 1; i++) {
      await checkAIChatRateLimit(user);
    }
    // 30s later: 10th request allowed
    vi.advanceTimersByTime(30_000);
    expect((await checkAIChatRateLimit(user)).allowed).toBe(true);
    // 31s later again: the 9 t0 timestamps are now >60s old → allowed again
    vi.advanceTimersByTime(31_000);
    expect((await checkAIChatRateLimit(user)).allowed).toBe(true);
  });

  it("tracks users independently", async () => {
    const a = `u-a-${Math.random()}`;
    const b = `u-b-${Math.random()}`;
    for (let i = 0; i < AI_CHAT_RATE_LIMIT.maxRequests; i++) {
      await checkAIChatRateLimit(a);
    }
    expect((await checkAIChatRateLimit(a)).allowed).toBe(false);
    expect((await checkAIChatRateLimit(b)).allowed).toBe(true);
  });

  it("recordAIChatRequest is safe to call after an allowed check", async () => {
    const user = `u-record-${Math.random()}`;
    let threw: unknown = null;
    try {
      await checkAIChatRateLimit(user);
      await recordAIChatRequest(user);
    } catch (err: unknown) {
      threw = err;
    }
    expect(threw).toBeNull();
  });
});

//
// Upstash synchronous decision layer (security-hardening audit)
//

const stubUpstash = () => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "http://fake-redis.test");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "tok");
};

const jsonResponse = (data: unknown) =>
  new Response(JSON.stringify(data), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

describe("Upstash: atomic synchronous EVAL decision", () => {
  it("decides from the deployed window and reports the authoritative remaining", async () => {
    stubUpstash();
    globalThis.fetch = fetchMock as typeof globalThis.fetch;
    // EVAL returns { allowed(1), reset, post-ZADD count }
    fetchMock.mockResolvedValue(jsonResponse([{ result: [1, Date.now() + 60_000, 3] }]));

    const result = await checkAIChatRateLimit(`u-up-allow-${Math.random()}`);

    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(AI_CHAT_RATE_LIMIT.maxRequests - 3);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // One EVAL pipeline; the confirm step is a no-op on the Redis backend.
    await recordAIChatRequest(`u-up-allow-${Math.random()}`);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("denies with retryAfter when the deployed window is at budget", async () => {
    stubUpstash();
    globalThis.fetch = fetchMock as typeof globalThis.fetch;
    fetchMock.mockResolvedValue(jsonResponse([{ result: [0, Date.now() + 40_000, 10] }]));

    const result = await checkAIChatRateLimit(`u-up-deny-${Math.random()}`);

    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
    expect(result.retryAfter).toBeGreaterThan(0);
    expect(result.retryAfter).toBeLessThanOrEqual(40);
  });

  it("FAILS OPEN on an unreachable Redis — falls back to the local projection", async () => {
    stubUpstash();
    globalThis.fetch = fetchMock as typeof globalThis.fetch;
    fetchMock.mockRejectedValue(new Error("ECONNREFUSED"));

    const user = `u-up-failopen-${Math.random()}`;
    const result = await checkAIChatRateLimit(user);

    expect(result.allowed).toBe(true); // never throws into a deny
    // The local fallback still reserves (burst safety) — a second full burst
    // from the same instance is bounded by the in-memory path.
    for (let i = 0; i < AI_CHAT_RATE_LIMIT.maxRequests; i++) {
      await checkAIChatRateLimit(user);
    }
    expect((await checkAIChatRateLimit(user)).allowed).toBe(false);
  });
});

//
// Supabase cooldown (security-hardening audit: no permanent demotion)
//

const stubSupabaseOnly = () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://fake-supabase.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");
};

describe("Supabase backend: structural error enters a cooldown, then retries", () => {
  it("peek failures fail open; a record failure starts the 5-min cooldown; the backend retries after it", async () => {
    stubSupabaseOnly();
    globalThis.fetch = fetchMock as typeof globalThis.fetch;
    // Every rate_limits HTTP call fails with a structural 404-shaped error.
    fetchMock.mockRejectedValue(new Error("Supabase rate_limits read HTTP 404"));

    const user = `u-cool-${Math.random()}`;

    // 1. Check: peek attempt fails → fail open.
    expect(await checkAIChatRateLimit(user)).toEqual(
      expect.objectContaining({ allowed: true }),
    );
    // 2. Record: the upsert failure sets the cooldown.
    await recordAIChatRequest(user);
    expect(supabaseBackendInCooldown()).toBe(true);

    const callsAtCooldownStart = fetchMock.mock.calls.length;

    // 3. Inside the cooldown: no Supabase re-attempts.
    await checkAIChatRateLimit(`${user}-b`);
    expect(fetchMock.mock.calls.length).toBe(callsAtCooldownStart);

    // 4. After the 5-min cooldown: the backend is retried.
    vi.advanceTimersByTime(5 * 60_000 + 1);
    expect(supabaseBackendInCooldown()).toBe(false);
    await checkAIChatRateLimit(`${user}-c`);
    expect(fetchMock.mock.calls.length).toBeGreaterThan(callsAtCooldownStart);
  });
});

//
// Opportunistic sweep (security-hardening audit: no unbounded Map growth)
//

describe("sweepRateLimit", () => {
  it("drops keys whose window has fully expired and keeps freshly used ones", async () => {
    // Spin up the window bound with an active user (never expires in-scene).
    const active = `u-sweep-active-${Math.random()}`;
    await checkAIChatRateLimit(active);

    // Synthetic expired key: registered through the generic core with a short
    // window and aged out via fake timers.
    const expired = `rate_limit:ai_chat:u-sweep-expired-${Math.random()}`;
    await checkRateLimit(expired, {
      windowMs: 1,
      maxRequests: 10,
      keyPrefix: "",
    });
    vi.advanceTimersByTime(2);

    // First sweep: the expired key is dropped (>=1), the active one survives.
    const first = sweepRateLimit();
    expect(first).toBeGreaterThanOrEqual(1);
    // Second sweep: nothing stale remains.
    expect(sweepRateLimit()).toBe(0);
  });
});

describe("AUTH_SYNC config", () => {
  it("exposes the auth-sync limiter for the sync route", () => {
    expect(AUTH_SYNC_RATE_LIMIT.maxRequests).toBe(6);
    expect(AUTH_SYNC_RATE_LIMIT.keyPrefix).toBe("rate_limit:auth_sync:");
  });
});
