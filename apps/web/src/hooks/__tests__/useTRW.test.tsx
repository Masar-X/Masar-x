import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";

// TRW hooks build their client via createClient() per call — mock the module
// and hand back the shared chain recorder's client.
const { chain, authState } = await vi.hoisted(async () => {
  const { createSupabaseMock } = await import("@/test/mocks/supabase");
  return {
    chain: createSupabaseMock(),
    authState: { user: { id: "user-1" } } as { user: { id: string } | null },
  };
});

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => chain.supabase,
}));

// #421: the TRW hooks read the signed-in user from AuthContext so their query
// keys can be user-scoped. Tests drive identity by swapping authState.user.
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: authState.user }),
}));

import useTRWMembership from "../trw/useTRWMembership";
import useTRWProgress from "../trw/useTRWProgress";
import useTRWCategories from "../trw/useTRWCategories";
import { renderHookWithProviders } from "@/test/utils/render";

beforeEach(() => {
  chain.calls.length = 0;
  chain.resetResponses();
  authState.user = { id: "user-1" };
  vi.mocked(chain.supabase.auth.getUser).mockResolvedValue({
    data: { user: authState.user },
    error: null,
  } as never);
});

describe("useTRWMembership", () => {
  it("returns null without querying memberships for signed-out users", async () => {
    authState.user = null;
    const { result } = renderHookWithProviders(() => useTRWMembership());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
    expect(chain.calls.filter((c) => c.table === "trw_memberships")).toEqual([]);
  });

  it("queries active memberships with plan join for signed-in users", async () => {
    const membership = { id: "m1", plan: { id: "p1" } };
    chain.respondWith({ data: membership, error: null }, { table: "trw_memberships" });

    const { result } = renderHookWithProviders(() => useTRWMembership());
    await waitFor(() => expect(result.current.data).toEqual(membership));

    const eq = chain.calls.find((c) => c.table === "trw_memberships" && c.method === "eq");
    expect(eq!.args).toEqual(["user_id", "user-1"]);
    const is = chain.calls.find((c) => c.method === "is");
    expect(is!.args).toEqual(["revoked_at", null]);
    const or = chain.calls.find((c) => c.method === "or");
    expect(String(or!.args[0])).toContain("expires_at");
  });

  it("surfaces PostgREST errors as query errors", async () => {
    chain.respondWith(
      { data: null, error: { message: "rls denied" } },
      { table: "trw_memberships" },
    );
    const { result } = renderHookWithProviders(() => useTRWMembership());
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("TRW query keys are user-scoped (#421)", () => {
  it("caches membership under the user id, never under the bare constant key", async () => {
    const membership = { id: "m-a" };
    chain.respondWith({ data: membership, error: null }, { table: "trw_memberships" });

    const { result, queryClient } = renderHookWithProviders(() => useTRWMembership());
    await waitFor(() => expect(result.current.data).toEqual(membership));

    expect(queryClient.getQueryData(["trw-membership", "user-1"])).toEqual(membership);
    expect(queryClient.getQueryData(["trw-membership"])).toBeUndefined();
  });

  it("switch user -> the previous user's membership is never served", async () => {
    const membershipA = { id: "m-a", plan: { id: "plan-a" } };
    chain.respondWith({ data: membershipA, error: null }, { table: "trw_memberships" });

    const { result, queryClient, rerender } = renderHookWithProviders(() =>
      useTRWMembership(),
    );
    await waitFor(() => expect(result.current.data).toEqual(membershipA));

    // A different account signs in on this tab (SIGNED_IN without SIGNED_OUT).
    const membershipB = { id: "m-b", plan: { id: "plan-b" } };
    chain.calls.length = 0;
    chain.resetResponses();
    chain.respondWith({ data: membershipB, error: null }, { table: "trw_memberships" });
    authState.user = { id: "user-2" };
    rerender();

    // Nothing from the previous account while the new row loads.
    expect(result.current.data).toBeUndefined();

    await waitFor(() => expect(result.current.data).toEqual(membershipB));
    const eq = chain.calls.find((c) => c.table === "trw_memberships" && c.method === "eq");
    expect(eq!.args).toEqual(["user_id", "user-2"]);
    // The previous account's entry is untouched and unreachable from the new key.
    expect(queryClient.getQueryData(["trw-membership", "user-1"])).toEqual(membershipA);
  });

  it("scopes progress by user id as well", async () => {
    const progress = [{ material_id: "mt-1", completed_at: "2026-01-01" }];
    chain.respondWith({ data: progress, error: null }, { table: "trw_user_progress" });

    const { result, queryClient } = renderHookWithProviders(() => useTRWProgress());
    await waitFor(() => expect(result.current.data).toEqual(progress));

    expect(queryClient.getQueryData(["trw-progress", "user-1"])).toEqual(progress);
    expect(queryClient.getQueryData(["trw-progress"])).toBeUndefined();
  });
});

describe("useTRWCategories", () => {
  it("reads only published categories ordered by sort_order", async () => {
    chain.respondWith(
      { data: [{ id: "c1" }], error: null },
      { table: "trw_categories" },
    );
    const { result } = renderHookWithProviders(() => useTRWCategories());
    await waitFor(() => expect(result.current.data).toEqual([{ id: "c1" }]));

    const from = chain.calls.find((c) => c.table === "trw_categories");
    expect(from).toBeDefined();
    expect(chain.calls.find((c) => c.method === "eq")!.args).toEqual(["is_published", true]);
    expect(chain.calls.find((c) => c.method === "order")!.args).toEqual([
      "sort_order",
      { ascending: true },
    ]);
    // Contract: categories come from trw_categories, never from subjects.
    expect(chain.calls.some((c) => c.table === "subjects")).toBe(false);
  });
});
