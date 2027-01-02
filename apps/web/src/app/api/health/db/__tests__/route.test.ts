import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// /api/health/db — connectivity probe behind the same bearer contract as
// /api/mcp. The spec 040 seam exports isAuthorized; getSupabaseAdmin is the
// client seam for the probe itself.
vi.mock('@/lib/supabase/admin', () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { GET, isAuthorized } from '../route';

const getSupabaseAdminMock = vi.mocked(getSupabaseAdmin);

const SECRET = 'health-secret';

const req = (headers: Record<string, string> = {}) =>
  new Request('https://masarx.example/api/health/db', { headers });

// Secret-less open access is loopback-gated (security-hardening audit) — the
// dev convenience URL must resolve to a loopback host.
const devReq = (headers: Record<string, string> = {}) =>
  new Request('http://127.0.0.1:3000/api/health/db', { headers });

const EXPECTED_VERSION = '20261231000100';
const EXPECTED_NAME = 'schema_migrations_tracking';
const EXPECTED_FILE = `${EXPECTED_VERSION}_${EXPECTED_NAME}.sql`;

const IN_SYNC_RPC_RESULT = {
  data: [
    {
      version: EXPECTED_VERSION,
      name: EXPECTED_NAME,
      source: 'public.schema_migrations',
    },
  ],
  error: null,
};

/** PostgREST head-probe + migration-tracking RPC builder. */
const mockAdminProbe = (
  result: { data: unknown; error: unknown },
  rpcResult: { data: unknown; error: unknown } = IN_SYNC_RPC_RESULT,
) => {
  const limit = vi.fn(async () => result);
  const select = vi.fn(() => ({ limit }));
  const from = vi.fn(() => ({ select }));
  const rpc = vi.fn(async () => rpcResult);
  getSupabaseAdminMock.mockReturnValue({ from, rpc } as never);
  return { from, select, limit, rpc };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('HEALTH_CHECK_SECRET', '');
  vi.stubEnv('MASARX_EXPECTED_MIGRATION_VERSION', EXPECTED_VERSION);
  vi.stubEnv('MASARX_EXPECTED_MIGRATION_NAME', EXPECTED_NAME);
  vi.stubEnv('MASARX_EXPECTED_MIGRATION_FILE', EXPECTED_FILE);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('isAuthorized — env matrix', () => {
  it('FAILS CLOSED in production without HEALTH_CHECK_SECRET', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('HEALTH_CHECK_SECRET', '');

    expect(isAuthorized(req())).toBe(false);
  });

  it('production fails closed even with a bearer header present', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('HEALTH_CHECK_SECRET', '');

    expect(isAuthorized(req({ authorization: 'Bearer guess' }))).toBe(false);
  });

  it('secret-less access on a public host is now CLOSED (loopback gate)', () => {
    // NODE_ENV=test was stubbed in beforeEach — never grants the secret-less path.
    expect(isAuthorized(req())).toBe(false);
  });

  it('secret-less access stays open on a loopback-bound request', () => {
    expect(isAuthorized(devReq())).toBe(true);
  });

  it('secret-less access opens through the desktop loopback marker', () => {
    vi.stubEnv('MASARX_DESKTOP_LOOPBACK', '1');
    expect(isAuthorized(req())).toBe(true);
  });

  it('the desktop loopback marker never overrides the production fail-closed gate', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('MASARX_DESKTOP_LOOPBACK', '1');
    expect(isAuthorized(req())).toBe(false);
  });

  it('accepts the exact bearer token when configured', () => {
    vi.stubEnv('HEALTH_CHECK_SECRET', SECRET);
    expect(isAuthorized(req({ authorization: `Bearer ${SECRET}` }))).toBe(true);
  });

  it.each([
    ['Bearer wrong', 'mismatched token'],
    [SECRET, 'raw secret, no Bearer prefix'],
  ])('rejects "%s" (%s)', (header) => {
    vi.stubEnv('HEALTH_CHECK_SECRET', SECRET);
    expect(isAuthorized(req({ authorization: header }))).toBe(false);
  });

  it('rejects a missing Authorization header when a secret is configured', () => {
    vi.stubEnv('HEALTH_CHECK_SECRET', SECRET);
    expect(isAuthorized(req())).toBe(false);
  });
});

describe('GET — probe contract', () => {
  it('returns 403 for an unauthorized caller without touching the admin client', async () => {
    // Production + no secret → fail-closed before the probe.
    vi.stubEnv('NODE_ENV', 'production');

    const res = await GET(req());
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({ error: 'Unauthorized' });
    expect(getSupabaseAdminMock).not.toHaveBeenCalled();
  });

  it('returns 403 for a secret-less non-loopback caller even outside production', async () => {
    // Security-hardening audit: the loopback gate on the GET path.
    const res = await GET(req());
    expect(res.status).toBe(403);
    expect(getSupabaseAdminMock).not.toHaveBeenCalled();
  });

  it('reports healthy with probe=supabase-rest and in_sync migrations on a clean round-trip', async () => {
    mockAdminProbe({ data: null, error: null });

    const res = await GET(devReq());
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.status).toBe('healthy');
    expect(body.database).toBe('connected');
    expect(body.probe).toBe('supabase-rest');
    expect(typeof body.latency).toBe('string');
    expect(body.latency).toMatch(/ms$/);
    expect(typeof body.timestamp).toBe('string');
    expect(body.migrations).toEqual({
      inSync: true,
      status: 'in_sync',
      expected: {
        version: EXPECTED_VERSION,
        name: EXPECTED_NAME,
        file: EXPECTED_FILE,
      },
      applied: {
        version: EXPECTED_VERSION,
        name: EXPECTED_NAME,
        source: 'public.schema_migrations',
      },
    });
  });

  it('reports degraded with behind mismatch when the database lags behind repo migrations', async () => {
    mockAdminProbe(
      { data: null, error: null },
      {
        data: [
          {
            version: '20261227120000',
            name: 'student_subject_overrides',
            source: 'supabase_migrations.schema_migrations',
          },
        ],
        error: null,
      },
    );

    const res = await GET(devReq());
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.status).toBe('degraded');
    expect(body.database).toBe('connected');
    expect(body.migrations).toEqual({
      inSync: false,
      status: 'behind',
      reason: 'database_behind_repo',
      expected: {
        version: EXPECTED_VERSION,
        name: EXPECTED_NAME,
        file: EXPECTED_FILE,
      },
      applied: {
        version: '20261227120000',
        name: 'student_subject_overrides',
        source: 'supabase_migrations.schema_migrations',
      },
    });
  });

  it('reports healthy when MCP apply_migration recorded a later UTC version with the same migration name', async () => {
    mockAdminProbe(
      { data: null, error: null },
      {
        data: [
          {
            version: '20261231184500',
            name: EXPECTED_NAME,
            source: 'supabase_migrations.schema_migrations',
          },
        ],
        error: null,
      },
    );

    const res = await GET(devReq());
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.status).toBe('healthy');
    expect(body.migrations.inSync).toBe(true);
    expect(body.migrations.status).toBe('in_sync');
  });

  it('reports degraded/untracked when the tracking RPC has not been installed in the database yet', async () => {
    mockAdminProbe(
      { data: null, error: null },
      {
        data: null,
        error: {
          code: 'PGRST202',
          message:
            'Could not find the function public.get_latest_applied_migration in the schema cache',
        },
      },
    );

    const res = await GET(devReq());
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.status).toBe('degraded');
    expect(body.database).toBe('connected');
    expect(body.migrations).toEqual({
      inSync: false,
      status: 'untracked',
      reason: 'tracking_not_installed',
      expected: {
        version: EXPECTED_VERSION,
        name: EXPECTED_NAME,
        file: EXPECTED_FILE,
      },
      applied: null,
    });
  });

  it('reports degraded/untracked when the tracking RPC returns zero rows', async () => {
    mockAdminProbe({ data: null, error: null }, { data: [], error: null });

    const res = await GET(devReq());
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.status).toBe('degraded');
    expect(body.migrations.inSync).toBe(false);
    expect(body.migrations.status).toBe('untracked');
    expect(body.migrations.reason).toBe('no_migrations_recorded');
  });

  it('reports degraded/error when the tracking RPC fails unexpectedly while keeping database=connected', async () => {
    mockAdminProbe(
      { data: null, error: null },
      {
        data: null,
        error: { code: '42501', message: 'permission denied for function' },
      },
    );

    const res = await GET(devReq());
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.status).toBe('degraded');
    expect(body.database).toBe('connected');
    expect(body.migrations).toEqual({
      inSync: false,
      status: 'error',
      expected: {
        version: EXPECTED_VERSION,
        name: EXPECTED_NAME,
        file: EXPECTED_FILE,
      },
      applied: null,
      error: 'permission denied for function',
    });
  });

  it('reports unhealthy with the PostgREST error fields on probe failure without querying migration RPC', async () => {
    const { rpc } = mockAdminProbe({
      data: null,
      error: { message: 'relation missing', code: '42P01' },
    });

    const res = await GET(devReq());
    expect(res.status).toBe(500);

    const body = await res.json();
    expect(body.status).toBe('unhealthy');
    expect(body.database).toBe('disconnected');
    expect(body.error).toBe('relation missing');
    expect(body.code).toBe('42P01');
    expect(body.probe).toBe('supabase-rest');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('issues one head probe against profiles and one get_latest_applied_migration RPC', async () => {
    const { from, select, limit, rpc } = mockAdminProbe({
      data: null,
      error: null,
    });

    await GET(devReq());
    expect(from).toHaveBeenCalledWith('profiles');
    expect(select).toHaveBeenCalledWith('id', { head: true });
    expect(limit).toHaveBeenCalledWith(1);
    expect(rpc).toHaveBeenCalledWith('get_latest_applied_migration');
  });

  it('maps a thrown admin-client construction to the unhealthy 500', async () => {
    getSupabaseAdminMock.mockImplementation(() => {
      throw new Error('Supabase admin client requires NEXT_PUBLIC_SUPABASE_URL');
    });

    const res = await GET(devReq());
    expect(res.status).toBe(500);

    const body = await res.json();
    expect(body.status).toBe('unhealthy');
    expect(body.database).toBe('disconnected');
    expect(body.error).toContain('Supabase admin client requires');
  });
});
