import { logger } from '@/lib/logger';

/**
 * Sliding-window rate limiting with pluggable durable backends (spec T006/FR-004;
 * security-hardening audit rework of the decision layer).
 *
 * Backend priority:
 *   (a) Upstash Redis REST - when UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
 *       are set. The DECISION is now made synchronously by an atomic Lua EVAL
 *       (prune → count → conditional ZADD → PEXPIRE in one round trip): the
 *       deployed window is authoritative, so multi-instance Vercel budgets are
 *       enforced globally. Previously each instance decided against its own
 *       in-memory projection and durable state was merged fire-and-forget,
 *       making the effective budget ~N×maxRequests.
 *   (b) Supabase REST via service role - when NEXT_PUBLIC_SUPABASE_URL +
 *       SUPABASE_SERVICE_ROLE_KEY are set (and the backend is not in cooldown).
 *       Uses the existing `rate_limits` table (006_system_and_security.sql:
 *       id, key UNIQUE, hits, last_hit) via POST /rest/v1/rate_limits upsert
 *       (on_conflict=key). Read-then-upsert races between instances can only
 *       under-count (fail-open direction).
 *   (c) In-memory Map (per-instance behaviour; one-time production warning):
 *       synchronous fallback when no durable backend is configured OR the
 *       backend errors (fail-open: log + decide on the local projection,
 *       never throw).
 *
 * The exported API is async (API routes await it). `checkRateLimit` reserves
 * one slot (a ZADD inside the EVAL when Redis is configured); `recordRateLimit`
 * confirms against the (b) backend and is a no-op on (a) — denied requests
 * intentionally never consume budget.
 *
 * `supabaseDemoted` became a cooldown: a structural error (missing table etc.)
 * pauses the Supabase backend for DEMOTION_COOLDOWN_MS and it is retried after
 * that instead of permanently downgrading the process to memory-only.
 */

interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
}

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetTime: number;
  retryAfter?: number;
}

// AI Chat rate limit configuration
const AI_CHAT_RATE_LIMIT: RateLimitConfig = {
  windowMs: 60 * 1000, // 1 minute window
  maxRequests: 10, // 10 requests per window
  keyPrefix: 'rate_limit:ai_chat:',
};

// Auth/profile-sync limiter (security-hardening audit): /api/auth/sync used to
// be unthrottled — every call is a service-role round trip plus a layout-wide
// revalidatePath, so an authenticated client (or a buggy loop) could churn the
// revalidation ladder indefinitely. 6 req/min per user bounds it.
const AUTH_SYNC_RATE_LIMIT: RateLimitConfig = {
  windowMs: 60 * 1000,
  maxRequests: 6,
  keyPrefix: 'rate_limit:auth_sync:',
};

const FETCH_TIMEOUT_MS = 5_000;

// Security-hardening audit: cooldown after a structural Supabase error. The
// previous `supabaseDemoted` boolean was a one-way demotion — a single
// transient-matching error (the regex includes broad patterns such as
// /does not exist/i) permanently downgraded the process to memory-only.
const DEMOTION_COOLDOWN_MS = 5 * 60_000;

// ---------------------------------------------------------------------------
// Backend configuration (static process.env property access so the values are
// also visible in edge bundles; nothing is ever logged).
// ---------------------------------------------------------------------------

interface UpstashConfig {
  url: string;
  token: string;
}

interface SupabaseConfig {
  url: string;
  serviceKey: string;
}

const getUpstashConfig = (): UpstashConfig | undefined => {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url, token } : undefined;
};

const getSupabaseConfig = (): SupabaseConfig | undefined => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && serviceKey ? { url, serviceKey } : undefined;
};

let warnedNoDurableStore = false;

const warnNoDurableStoreOnce = (): void => {
  if (warnedNoDurableStore) return;
  warnedNoDurableStore = true;
  if (process.env.NODE_ENV === 'production') {
    // #284: surfaced — limits silently unenforced across instances after a
    // Redis/env regression must reach the Sentry envelope.
    logger.warn('rate limiting: no durable store configured, using in-memory Map', {
      hint: 'Set UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN (or NEXT_PUBLIC_SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY) to enforce limits across instances',
    });
  }
};

// Throttled store-error logging: FAIL OPEN means log + allow, never throw.
const lastStoreErrorLogAt = new Map<string, number>();

const logStoreError = (backend: string, scope: string, err: unknown): void => {
  const now = Date.now();
  if (now - (lastStoreErrorLogAt.get(scope) ?? 0) < 60_000) return;
  lastStoreErrorLogAt.set(scope, now);
  // #284: surfaced — fail-open masking an unreachable store is the exact
  // class of silent degradation this sweep targets. Throttle kept.
  logger.error(`[rate-limit] ${backend} store error (${scope}) - failing open`, err);
};

// ---------------------------------------------------------------------------
// Local sliding-window projection (the synchronous fallback decision layer)
// ---------------------------------------------------------------------------

// key -> request timestamps (ms) inside the current sliding window
const rateLimitStore = new Map<string, number[]>();
// Per-key windowMs snapshot (recorded on every reserve) — lets the opportunistic
// sweep decide expiry per key without keeping the full config table.
const rateLimitWindowMs = new Map<string, number>();

const knownWindowMsUpperBound = (): number => {
  let max = AI_CHAT_RATE_LIMIT.windowMs;
  for (const windowMs of rateLimitWindowMs.values()) {
    if (windowMs > max) max = windowMs;
  }
  return max;
};

const getRateLimitKey = (config: RateLimitConfig, userId: string): string =>
  `${config.keyPrefix}${userId}`;

const pruneTimestamps = (timestamps: number[], now: number, windowMs: number): number[] => {
  const cutoff = now - windowMs;
  let start = 0;
  while (start < timestamps.length && timestamps[start] <= cutoff) start += 1;
  return start === 0 ? timestamps : timestamps.slice(start);
};

/** Returns the stored, pruned timestamp array for the key. */
const getLocalWindow = (key: string, now: number, windowMs: number): number[] => {
  const existing = rateLimitStore.get(key);
  if (!existing) return [];
  const pruned = pruneTimestamps(existing, now, windowMs);
  if (pruned.length === 0) rateLimitStore.delete(key);
  else rateLimitStore.set(key, pruned);
  return pruned;
};

const clampTimestamp = (ts: number, now: number, windowMs: number): number => {
  if (!Number.isFinite(ts)) return now;
  return Math.min(Math.max(ts, now - windowMs + 1), now);
};

/**
 * Merge an authoritative remote request count (e.g. the EVAL's window count)
 * into the local projection. We only ever raise the local count (conservative);
 * missing requests are represented as synthetic timestamps at `syntheticAt`.
 */
const mergeRemoteCount = (
  key: string,
  remoteCount: number,
  config: RateLimitConfig,
  options?: { now?: number; syntheticAt?: number },
): void => {
  if (!Number.isFinite(remoteCount) || remoteCount <= 0) return;
  const now = options?.now ?? Date.now();
  const window = getLocalWindow(key, now, config.windowMs);
  const deficit = Math.min(
    Math.floor(remoteCount) - window.length,
    config.maxRequests,
  );
  if (deficit <= 0) return;
  const at = clampTimestamp(options?.syntheticAt ?? now, now, config.windowMs);
  for (let i = 0; i < deficit; i += 1) window.push(at);
  rateLimitStore.set(key, window);
};

const reserveLocally = (key: string, config: RateLimitConfig): void => {
  const now = Date.now();
  const window = getLocalWindow(key, now, config.windowMs);
  window.push(now);
  rateLimitStore.set(key, window);
  rateLimitWindowMs.set(key, config.windowMs);
};

const localDecision = (config: RateLimitConfig, key: string): RateLimitResult => {
  const now = Date.now();
  const window = getLocalWindow(key, now, config.windowMs);

  if (window.length >= config.maxRequests) {
    const resetTime = window[0] + config.windowMs;
    return {
      allowed: false,
      remaining: 0,
      resetTime,
      retryAfter: Math.max(1, Math.ceil((resetTime - now) / 1000)),
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, config.maxRequests - window.length - 1),
    resetTime: window.length > 0 ? window[0] + config.windowMs : now + config.windowMs,
  };
};

// ---------------------------------------------------------------------------
// Backend (a): Upstash Redis REST (plain fetch, one EVAL round trip)
// ---------------------------------------------------------------------------

const newRequestId = (): string => {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2)}-${Math.random().toString(36).slice(2)}`;
};

// KEYS[1] = rate-limit key
// ARGV[1] = now (ms) — the new score
// ARGV[2] = windowMs — PEXPIRE + reset offset
// ARGV[3] = maxRequests
// ARGV[4] = request id (unique member)
// Returns { allowed(1|0), resetMs, windowCount }
// - denied: reset = earliest score + windowMs (0 count → now + windowMs)
// - allowed: reset = now + windowMs, count = post-ZADD window size
const UPSTASH_DECISION_LUA = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, ARGV[1] - ARGV[2])
local count = redis.call('ZCARD', KEYS[1])
if count >= tonumber(ARGV[3]) then
  local first = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  local reset = first[2] and (tonumber(first[2]) + tonumber(ARGV[2]))
    or (tonumber(ARGV[1]) + tonumber(ARGV[2]))
  redis.call('PEXPIRE', KEYS[1], ARGV[2])
  return {0, reset, count}
end
redis.call('ZADD', KEYS[1], ARGV[1], ARGV[4])
local finalCount = redis.call('ZCARD', KEYS[1])
redis.call('PEXPIRE', KEYS[1], ARGV[2])
return {1, tonumber(ARGV[1]) + tonumber(ARGV[2]), finalCount}
`;

const fetchTimeoutSignal = (): AbortSignal | undefined => {
  try {
    return typeof AbortSignal !== 'undefined' &&
      typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(FETCH_TIMEOUT_MS)
      : undefined;
  } catch {
    return undefined;
  }
};

interface UpstashPipelineItem {
  result?: unknown;
  error?: string | null;
}

const upstashPipeline = async (
  upstash: UpstashConfig,
  commands: unknown[][],
): Promise<unknown[]> => {
  const res = await fetch(`${upstash.url.replace(/\/+$/, '')}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${upstash.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
    signal: fetchTimeoutSignal(),
  });
  if (!res.ok) throw new Error(`Upstash pipeline HTTP ${res.status}`);
  const data = (await res.json()) as UpstashPipelineItem[];
  if (!Array.isArray(data)) throw new Error('Upstash pipeline: unexpected response shape');
  const failed = data.find(
    (item) => item && typeof item.error === 'string' && item.error.length > 0,
  );
  if (failed) throw new Error(`Upstash pipeline error: ${String(failed.error)}`);
  return data.map((item) => item?.result);
};

/** Atomic synchronous decision against the deployed Upstash window. */
const decideUpstash = async (
  config: RateLimitConfig,
  key: string,
  upstash: UpstashConfig,
): Promise<RateLimitResult> => {
  const now = Date.now();
  const results = await upstashPipeline(upstash, [
    ['eval', UPSTASH_DECISION_LUA, '1', key, String(now), String(config.windowMs),
      String(config.maxRequests), newRequestId()],
  ]);

  const tuple = results[0];
  const allowedFlag = Array.isArray(tuple) ? Number(tuple[0]) : Number.NaN;
  const resetMs = Array.isArray(tuple) ? Number(tuple[1]) : Number.NaN;
  const count = Array.isArray(tuple) ? Number(tuple[2]) : Number.NaN;
  if (!Number.isFinite(allowedFlag)) {
    throw new Error('Upstash EVAL: unexpected result shape');
  }

  // Keep the fallback projection roughly in sync for the error path.
  mergeRemoteCount(key, count, config, { now });

  const resetTime = Number.isFinite(resetMs) ? resetMs : now + config.windowMs;
  if (allowedFlag === 1) {
    rateLimitWindowMs.set(key, config.windowMs);
    return {
      allowed: true,
      remaining: Math.max(0, config.maxRequests - (Number.isFinite(count) ? count : 0)),
      resetTime,
    };
  }
  return {
    allowed: false,
    remaining: 0,
    resetTime,
    retryAfter: Math.max(1, Math.ceil((resetTime - now) / 1000)),
  };
};

// ---------------------------------------------------------------------------
// Backend (b): Supabase REST `rate_limits` upsert via service role.
// Table shape (006_system_and_security.sql): id uuid pk, key text UNIQUE,
// hits int, last_hit timestamptz, created_at timestamptz.
// ---------------------------------------------------------------------------

interface SupabaseRateLimitRow {
  hits?: unknown;
  last_hit?: unknown;
}

const isStructuralSupabaseError = (err: unknown): boolean => {
  const message = err instanceof Error ? err.message : String(err);
  // 404 (PGRST205: table/relation missing), 42P01 undefined_table, unknown column
  return /HTTP 404\b|42P01|PGRST20[45]|does not exist/i.test(message);
};

const reconcileSupabase = async (
  config: RateLimitConfig,
  key: string,
  op: 'peek' | 'record',
  supabase: SupabaseConfig,
): Promise<void> => {
  const now = Date.now();
  const base = supabase.url.replace(/\/+$/, '');
  const headers: Record<string, string> = {
    apikey: supabase.serviceKey,
    Authorization: `Bearer ${supabase.serviceKey}`,
    'Content-Type': 'application/json',
  };

  // Read the current row (missing row or missing table are both recoverable).
  const readRes = await fetch(
    `${base}/rest/v1/rate_limits?select=hits,last_hit&key=eq.${encodeURIComponent(key)}&limit=1`,
    { headers, signal: fetchTimeoutSignal() },
  );
  if (!readRes.ok) throw new Error(`Supabase rate_limits read HTTP ${readRes.status}`);
  const rows = (await readRes.json()) as SupabaseRateLimitRow[];
  const row = rows[0];
  const remoteHits = typeof row?.hits === 'number' ? row.hits : 0;
  const lastHitMs =
    typeof row?.last_hit === 'string' ? new Date(row.last_hit).getTime() : Number.NaN;
  // Hits outside the current window no longer count (window reset).
  const remoteActive =
    Number.isFinite(lastHitMs) && now - lastHitMs < config.windowMs ? remoteHits : 0;

  // Raise the local projection to the authoritative remote count.
  mergeRemoteCount(key, remoteActive, config, {
    now,
    syntheticAt: Number.isFinite(lastHitMs) ? lastHitMs : now,
  });

  if (op === 'peek') return;

  // Upsert the merged count (+ this request). Races between instances can only
  // under-count (fail-open direction).
  const localCount = getLocalWindow(key, now, config.windowMs).length;
  const newHits = Math.max(localCount, remoteActive + 1);
  const writeRes = await fetch(`${base}/rest/v1/rate_limits?on_conflict=key`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify([{ key, hits: newHits, last_hit: new Date(now).toISOString() }]),
    signal: fetchTimeoutSignal(),
  });
  if (!writeRes.ok) throw new Error(`Supabase rate_limits upsert HTTP ${writeRes.status}`);
};

// ---------------------------------------------------------------------------
// Decision engine (security-hardening audit: synchronous, backend-first)
// ---------------------------------------------------------------------------

let supabaseCooldownUntil = 0;

export const supabaseBackendInCooldown = (): boolean => Date.now() < supabaseCooldownUntil;

const decideSynchronously = async (
  config: RateLimitConfig,
  key: string,
): Promise<RateLimitResult> => {
  const upstash = getUpstashConfig();

  if (upstash) {
    try {
      return await decideUpstash(config, key, upstash);
    } catch (err: unknown) {
      // FAIL OPEN: the durable state is unreachable — fall back to the local
      // projection (throttled log; the denied path never throws).
      logStoreError('upstash', 'decide', err);
      const decision = localDecision(config, key);
      if (decision.allowed) reserveLocally(key, config);
      return decision;
    }
  }

  const supabase = getSupabaseConfig();
  if (supabase) {
    if (Date.now() >= supabaseCooldownUntil) {
      try {
        // Authoritative reconcile before the local projection decides — a
        // freshly restarted instance must not grant a budget the deployed
        // window already spent.
        await reconcileSupabase(config, key, 'peek', supabase);
      } catch (err: unknown) {
        logStoreError('supabase', 'peek', err);
      }
    }
    const decision = localDecision(config, key);
    if (decision.allowed) reserveLocally(key, config);
    return decision;
  }

  warnNoDurableStoreOnce();
  const decision = localDecision(config, key);
  if (decision.allowed) reserveLocally(key, config);
  return decision;
};

const recordDurably = async (config: RateLimitConfig, key: string): Promise<void> => {
  const supabase = getSupabaseConfig();
  if (!supabase) return;
  if (Date.now() < supabaseCooldownUntil) return;
  try {
    await reconcileSupabase(config, key, 'record', supabase);
  } catch (err: unknown) {
    // FAIL OPEN: the local (approximate) reservation stands.
    if (isStructuralSupabaseError(err)) {
      supabaseCooldownUntil = Date.now() + DEMOTION_COOLDOWN_MS;
      logStoreError('supabase', 'cooldown-started', err);
      return;
    }
    logStoreError('supabase', 'record', err);
  }
};

// ---------------------------------------------------------------------------
// Opportunistic sweep (security-hardening audit)
//
// rateLimitStore entries were previously deleted only when a later access
// pruned them to empty — one-off/rotating user ids (annulled or ephemeral
// keys) left stale arrays resident forever. `sweepRateLimitStore` drops every
// key whose window has fully expired against the largest configured window
// bound; it runs opportunistically (no timers — serverless runtimes suspend
// between requests) and is exported for direct testing.
// ---------------------------------------------------------------------------

const sweepRateLimitStore = (): number => {
  const now = Date.now();
  const windowBound = knownWindowMsUpperBound();
  let dropped = 0;
  for (const key of Array.from(rateLimitStore.keys())) {
    const perKeyWindow = rateLimitWindowMs.get(key) ?? windowBound;
    if (getLocalWindow(key, now, perKeyWindow).length === 0) {
      rateLimitWindowMs.delete(key);
      dropped += 1;
    }
  }
  return dropped;
};

export const sweepRateLimit = (): number => sweepRateLimitStore();

// ---------------------------------------------------------------------------
// Exported API
// ---------------------------------------------------------------------------

/**
 * Check and reserve one request slot for `key` (which must already embed the
 * config's `keyPrefix` plus the caller-scoped id).
 */
export async function checkRateLimit(
  key: string,
  config: RateLimitConfig,
): Promise<RateLimitResult> {
  return decideSynchronously(config, key);
}

export async function checkAIChatRateLimit(userId: string): Promise<RateLimitResult> {
  return checkRateLimit(getRateLimitKey(AI_CHAT_RATE_LIMIT, userId), AI_CHAT_RATE_LIMIT);
}

/**
 * Confirm a checked request against the durable (b) backend. On (a) (Redis)
 * the slot was already ZADDed inside the atomic EVAL at decision time, and
 * denied requests never consume budget — so this is a no-op there.
 */
export async function recordRateLimit(
  key: string,
  config: RateLimitConfig,
): Promise<void> {
  await recordDurably(config, key);
}

export async function recordAIChatRequest(userId: string): Promise<void> {
  await recordRateLimit(getRateLimitKey(AI_CHAT_RATE_LIMIT, userId), AI_CHAT_RATE_LIMIT);
}

export { AI_CHAT_RATE_LIMIT, AUTH_SYNC_RATE_LIMIT };
