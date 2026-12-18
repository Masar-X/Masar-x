import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";

// The hook reads through quizService (src/lib/quiz), which imports the
// browser-client singleton — mock that module and the service runs for real
// against the chain recorder, like the useTRW suites.
const { chain, authState } = await vi.hoisted(async () => {
  const { createSupabaseMock } = await import("@/test/mocks/supabase");
  return {
    chain: createSupabaseMock(),
    authState: { user: { id: "user-1" } } as { user: { id: string } | null },
  };
});

vi.mock("@/lib/supabase", () => ({ supabase: chain.supabase }));

// #421: the hook reads the signed-in user from AuthContext so its query key
// can be user-scoped. Tests drive identity by swapping authState.user.
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: authState.user }),
}));

import useMyNumbers from "../useMyNumbers";
import { renderHookWithProviders } from "@/test/utils/render";

beforeEach(() => {
  chain.calls.length = 0;
  chain.resetResponses();
  authState.user = { id: "user-1" };
});

describe("useMyNumbers (#500)", () => {
  it("returns null without querying for signed-out users", async () => {
    authState.user = null;
    const { result } = renderHookWithProviders(() => useMyNumbers());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
    expect(chain.calls.filter((c) => c.table === "quiz_attempts")).toEqual([]);
    expect(chain.calls.filter((c) => c.table === "user_progress")).toEqual([]);
  });

  it("runs both user-scoped reads with the quizzes(subject) embed", async () => {
    chain.respondWith(
      {
        data: [
          {
            id: "a-1",
            quiz_id: "q-1",
            score: 8,
            total_questions: 10,
            finished_at: "2026-12-15T10:00:00Z",
            created_at: "2026-12-15T09:00:00Z",
            quizzes: { subject: "Math" },
          },
          {
            id: "a-2",
            quiz_id: null,
            score: 0,
            total_questions: 0,
            finished_at: null,
            created_at: "2026-12-16T09:00:00Z",
            quizzes: null,
          },
        ],
        error: null,
      },
      { table: "quiz_attempts" },
    );
    chain.respondWith(
      { data: [{ content_id: "item-1" }, { content_id: "item-2" }], error: null },
      { table: "user_progress" },
    );

    const { result, queryClient } = renderHookWithProviders(() => useMyNumbers());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.data).toEqual({
      attempts: [
        {
          score: 8,
          total_questions: 10,
          finished_at: "2026-12-15T10:00:00Z",
          created_at: "2026-12-15T09:00:00Z",
          subject: "Math",
        },
        {
          score: 0,
          total_questions: 0,
          finished_at: null,
          created_at: "2026-12-16T09:00:00Z",
          subject: null,
        },
      ],
      progressIds: ["item-1", "item-2"],
    });

    const select = chain.calls.find(
      (c) => c.table === "quiz_attempts" && c.method === "select",
    );
    expect(String(select!.args[0])).toContain("quizzes(subject)");
    const order = chain.calls.find(
      (c) => c.table === "quiz_attempts" && c.method === "order",
    );
    expect(order!.args).toEqual(["created_at", { ascending: false }]);
    const attemptEq = chain.calls.find(
      (c) => c.table === "quiz_attempts" && c.method === "eq",
    );
    expect(attemptEq!.args).toEqual(["user_id", "user-1"]);
    const progressEq = chain.calls.find(
      (c) => c.table === "user_progress" && c.method === "eq",
    );
    expect(progressEq!.args).toEqual(["user_id", "user-1"]);

    // #421: the cache entry is keyed by the signed-in id.
    expect(queryClient.getQueryData(["my-numbers", "user-1"])).toBeDefined();
    expect(queryClient.getQueryData(["my-numbers"])).toBeUndefined();
  });

  it("surfaces supabase errors as query errors", async () => {
    chain.respondWith(
      { data: null, error: { message: "rls denied" } },
      { table: "quiz_attempts" },
    );
    const { result } = renderHookWithProviders(() => useMyNumbers());
    await waitFor(() => expect(result.current.isError).toBe(true));
  });

  it("never serves the previous account's entry after an identity switch", async () => {
    chain.respondWith(
      {
        data: [
          {
            id: "a-1",
            quiz_id: null,
            score: 5,
            total_questions: 10,
            finished_at: "2026-12-15T10:00:00Z",
            created_at: "2026-12-15T09:00:00Z",
            quizzes: { subject: "Math" },
          },
        ],
        error: null,
      },
      { table: "quiz_attempts" },
    );
    chain.respondWith({ data: [], error: null }, { table: "user_progress" });

    const { result, rerender } = renderHookWithProviders(() => useMyNumbers());
    await waitFor(() =>
      expect(result.current.data?.attempts[0]?.subject).toBe("Math"),
    );

    // A different account signs in on this tab (SIGNED_IN without SIGNED_OUT).
    chain.calls.length = 0;
    chain.resetResponses();
    chain.respondWith(
      {
        data: [
          {
            id: "a-9",
            quiz_id: null,
            score: 1,
            total_questions: 10,
            finished_at: "2026-12-16T10:00:00Z",
            created_at: "2026-12-16T09:00:00Z",
            quizzes: { subject: "Physics" },
          },
        ],
        error: null,
      },
      { table: "quiz_attempts" },
    );
    chain.respondWith({ data: [], error: null }, { table: "user_progress" });
    authState.user = { id: "user-2" };
    rerender();

    // Nothing from the previous account while the new entry loads.
    expect(result.current.data).toBeUndefined();
    await waitFor(() =>
      expect(result.current.data?.attempts[0]?.subject).toBe("Physics"),
    );
    const eq = chain.calls.find(
      (c) => c.table === "quiz_attempts" && c.method === "eq",
    );
    expect(eq!.args).toEqual(["user_id", "user-2"]);
  });
});
