import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';

// Spec 061 (audit WS2 / MID-2 remainder): the admin layout must NOT run its
// own `admins` re-gate — the proxy (src/lib/supabase/proxy.ts) is the single
// admin gate, metadata-first with an admins-table fallback. Driven through
// the shared chain-recording Supabase mock (spec-040 W5 pattern) so the
// PostgREST call count is asserted exactly.
vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(),
}));

// Outside an RSC render pass, react's cache() memoizes at module level —
// pass it through so every test gets fresh calls.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: (fn: (...args: never[]) => unknown) => fn,
}));

const redirectMock = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock('next/navigation', () => ({
  redirect: (url: string) => redirectMock(url),
}));

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({ getAll: () => [], set: vi.fn() })),
}));

import { createServerClient } from '@supabase/ssr';
import AdminLayout from '../layout';
import { createSupabaseMock, type RecordedChain } from '../../../../test/mocks/supabase';

const createServerClientMock = vi.mocked(createServerClient);

const makeUser = (appMetadata: Record<string, unknown> = {}): User =>
  ({
    id: 'u-1',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: appMetadata,
    user_metadata: {},
    created_at: '2026-01-01T00:00:00Z',
  }) as unknown as User;

let chain: RecordedChain;

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://sb.example.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key-123');
  chain = createSupabaseMock();
  createServerClientMock.mockReset();
  createServerClientMock.mockImplementation((() => chain.supabase) as never);
  redirectMock.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const adminsCalls = () => chain.calls.filter((c) => c.table === 'admins');

const render = (locale: string, children = 'admin-children') =>
  AdminLayout({ children, params: Promise.resolve({ locale }) });

describe('admin-dashboard layout (spec 061)', () => {
  it('renders children for a metadata-role admin with zero admins-table calls', async () => {
    chain.supabase.auth.getUser.mockResolvedValue({
      data: { user: makeUser({ role: 'admin' }) },
      error: null,
    } as never);

    await expect(render('ar')).resolves.toBe('admin-children');
    expect(adminsCalls()).toHaveLength(0);
  });

  it.each(['doctor', 'student_admin'])(
    'renders children for a metadata-role %s with zero admins-table calls',
    async (role) => {
      chain.supabase.auth.getUser.mockResolvedValue({
        data: { user: makeUser({ role }) },
        error: null,
      } as never);

      await expect(render('en')).resolves.toBe('admin-children');
      expect(adminsCalls()).toHaveLength(0);
    },
  );

  it('renders children for an admins-row admin without a metadata role (no re-gate either way)', async () => {
    chain.supabase.auth.getUser.mockResolvedValue({
      data: { user: makeUser({}) },
      error: null,
    } as never);

    await expect(render('en')).resolves.toBe('admin-children');
    expect(adminsCalls()).toHaveLength(0);
  });

  it('redirects anonymous renders to the locale login (gate contract preserved)', async () => {
    chain.supabase.auth.getUser.mockResolvedValue({
      data: { user: null },
      error: null,
    } as never);

    await expect(render('ar')).rejects.toThrow('NEXT_REDIRECT:/ar/login');
    expect(adminsCalls()).toHaveLength(0);
  });
});
