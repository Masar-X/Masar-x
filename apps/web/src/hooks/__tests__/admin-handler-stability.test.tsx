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
// confirmToast waits for a user click — resolve immediately so the handler
// bodies can be exercised end-to-end below.
vi.mock("@/lib/confirmToast", () => ({ confirmToast: vi.fn(async () => true) }));
// useAppeals → useNotifications → useAuth: the stability probe only reads
// handler identities, so a minimal static auth context suffices.
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: null, isAdmin: false, loading: false }),
}));
// useSubjects pulls the academic/semester stack — stub them; the probes
// target the hook's own handler identities and bodies.
vi.mock("@/hooks/useUserAcademic", () => ({
  useUserAcademic: () => ({
    academic: { semester: 1, level: 1 },
    loading: false,
    reload: vi.fn(async () => {}),
  }),
}));
vi.mock("@/hooks/useEffectiveSemester", () => ({
  useEffectiveSemester: () => ({
    semester: 1,
    loading: false,
    error: null,
    source: "default",
  }),
}));

import { nextIntlMockFactory } from "@/test/mocks/next-intl";
import { useNews } from "../useNews";
import { useQuizzes } from "../useQuizzes";
import { useAppeals } from "../useAppeals";
import { useSubjects } from "../useSubjects";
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

    // Exercise the bodies once: the wrappers must not only be stable but
    // work (mutations resolve through the chain mock).
    await result.current.fetchNews();
    await result.current.addNews({ title: "t", content: "c" } as never, null, null, null);
    await result.current.toggleNewsStatus("n1", true);
    await result.current.deleteNews("n1");
    expect(chain.calls.some((c) => c.table === "news")).toBe(true);
  });

  it("useQuizzes keeps deleteQuiz/updateStatus/fetchQuizzes stable across re-renders", async () => {
    const { result, rerender } = renderHookWithProviders(() => useQuizzes());
    await waitFor(() => expect(result.current.loading).toBe(false));

    const first = result.current;
    rerender();
    expect(result.current.deleteQuiz).toBe(first.deleteQuiz);
    expect(result.current.updateStatus).toBe(first.updateStatus);
    expect(result.current.fetchQuizzes).toBe(first.fetchQuizzes);

    await result.current.updateStatus("q1", "approved");
    expect(chain.calls.some((c) => c.table === "quizzes")).toBe(true);
    await result.current.deleteQuiz("q1");
    expect(chain.calls.some((c) => c.method === "delete")).toBe(true);
  });

  it("useAppeals keeps acceptAppeal/rejectAppeal/deleteAppeal stable across re-renders", async () => {
    const { result, rerender } = renderHookWithProviders(() => useAppeals());
    await waitFor(() => expect(result.current.loading).toBe(false));

    const first = result.current;
    rerender();
    expect(result.current.acceptAppeal).toBe(first.acceptAppeal);
    expect(result.current.rejectAppeal).toBe(first.rejectAppeal);
    expect(result.current.deleteAppeal).toBe(first.deleteAppeal);

    await result.current.deleteAppeal("a1");
    await result.current.acceptAppeal("a1", "u1", "title");
    await result.current.rejectAppeal("a1", "u1", "title");
    expect(chain.calls.some((c) => c.table === "appeals")).toBe(true);
  });

  it("useSubjects keeps fetchSubjects/updateSubject/createSubject/deleteSubject/updateSubjectVisibility stable across re-renders", async () => {
    const { result, rerender } = renderHookWithProviders(() => useSubjects());

    const first = result.current;
    rerender();
    expect(result.current.fetchSubjects).toBe(first.fetchSubjects);
    expect(result.current.updateSubject).toBe(first.updateSubject);
    expect(result.current.createSubject).toBe(first.createSubject);
    expect(result.current.deleteSubject).toBe(first.deleteSubject);
    expect(result.current.updateSubjectVisibility).toBe(
      first.updateSubjectVisibility,
    );

    await result.current.createSubject({ name: "s" } as never);
    await result.current.updateSubject("s1", { name: "s2" });
    await result.current.deleteSubject("s1");
    await result.current.updateSubjectVisibility("s1", true);
    expect(chain.calls.some((c) => c.table === "subjects")).toBe(true);
  });
});
