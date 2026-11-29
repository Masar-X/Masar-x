import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";

// Spec 063 (audit RENDER-6): the admin page's memo()ed tab wrappers only
// bail when every handler prop they receive is referentially stable. The
// hooks expose those handlers — assert their identities survive re-renders
// (the mutation-object dep trap the audit flagged in useAppeals is the
// regression this pins).
const { chain } = await vi.hoisted(async () => {
  const { createSupabaseMock } = await import("@/test/mocks/supabase");
  return { chain: createSupabaseMock() };
});

vi.mock("@/lib/supabase", () => ({ supabase: chain.supabase }));
vi.mock("@/lib/queryCache", () => ({
  queryCache: { get: () => null, set: vi.fn(), delete: vi.fn() },
  cacheKeys: { settings: () => "test:settings" },
  cacheTTL: { summaries: 300_000, settings: 300_000 },
}));
vi.mock("next-intl", () => nextIntlMockFactory());
// useAppeals → useNotifications → useAuth: the stability probe only reads
// handler identities, so a minimal static auth context suffices.
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: null, isAdmin: false, loading: false }),
}));

import { nextIntlMockFactory } from "@/test/mocks/next-intl";
import { useNews } from "../useNews";
import { useQuizzes } from "../useQuizzes";
import { useAppeals } from "../useAppeals";
import { renderHookWithProviders } from "@/test/utils/render";

beforeEach(() => {
  chain.calls.length = 0;
  chain.respondWith({ data: [], error: null });
});

describe("admin hook handler stability (spec 063 / RENDER-6)", () => {
  it("useNews keeps addNews/toggleNewsStatus/deleteNews/fetchNews stable across re-renders", async () => {
    const { result, rerender } = renderHookWithProviders(() => useNews());
    await waitFor(() => expect(result.current.loading).toBe(false));

    const first = result.current;
    rerender();
    expect(result.current.addNews).toBe(first.addNews);
    expect(result.current.toggleNewsStatus).toBe(first.toggleNewsStatus);
    expect(result.current.deleteNews).toBe(first.deleteNews);
    expect(result.current.fetchNews).toBe(first.fetchNews);
    // useState setters were already stable — keep the contract explicit.
    expect(result.current.setShowAddNews).toBe(first.setShowAddNews);
  });

  it("useQuizzes keeps deleteQuiz/updateStatus/fetchQuizzes stable across re-renders", async () => {
    const { result, rerender } = renderHookWithProviders(() => useQuizzes());
    await waitFor(() => expect(result.current.loading).toBe(false));

    const first = result.current;
    rerender();
    expect(result.current.deleteQuiz).toBe(first.deleteQuiz);
    expect(result.current.updateStatus).toBe(first.updateStatus);
    expect(result.current.fetchQuizzes).toBe(first.fetchQuizzes);
  });

  it("useAppeals keeps acceptAppeal/rejectAppeal/deleteAppeal stable across re-renders", async () => {
    const { result, rerender } = renderHookWithProviders(() => useAppeals());
    await waitFor(() => expect(result.current.loading).toBe(false));

    const first = result.current;
    rerender();
    expect(result.current.acceptAppeal).toBe(first.acceptAppeal);
    expect(result.current.rejectAppeal).toBe(first.rejectAppeal);
    expect(result.current.deleteAppeal).toBe(first.deleteAppeal);
  });
});
