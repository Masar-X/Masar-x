// Issue #422 — unread count double-increments (optimistic insert + Realtime
// INSERT, no dedup). These tests drive both delivery paths with the same
// notification row and assert one list entry and one count increment.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { User } from "@supabase/supabase-js";

type RealtimeHandler = (payload: { new: unknown }) => void;

const { chain, authUser, realtime } = await vi.hoisted(async () => {
  const { createSupabaseMock } = await import("@/test/mocks/supabase");
  const chain = createSupabaseMock();
  const authUser = { id: "u-1" } as unknown as User;
  const realtime: { handler: RealtimeHandler | null } = { handler: null };
  return { chain, authUser, realtime };
});

vi.mock("@/lib/supabase", () => ({ supabase: chain.supabase }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: authUser }) }));
vi.mock("@/lib/queryCache", () => ({
  queryCache: {
    get: vi.fn(() => null),
    set: vi.fn(),
    invalidate: vi.fn(),
  },
  cacheKeys: { notifications: (id: string) => `notifications:${id}` },
  cacheTTL: { notifications: 60_000 },
}));

import { useNotifications } from "../useNotifications";

const mkNotif = (id: string, read = false) => ({
  id,
  user_id: "u-1",
  title: `t-${id}`,
  message: `m-${id}`,
  type: "system",
  read,
  related_id: null,
  related_type: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
});

beforeEach(() => {
  vi.clearAllMocks();
  chain.calls.length = 0;
  chain.resetResponses();
  chain.respondWith(
    { data: [], error: null },
    { table: "notifications", method: "limit" },
  );
  realtime.handler = null;
  chain.supabase.channel.mockImplementation((_name: string) => {
    const channel = {
      on: (_type: string, _filter: unknown, cb: RealtimeHandler) => {
        realtime.handler = cb;
        return channel;
      },
      subscribe: vi.fn(() => channel),
      unsubscribe: vi.fn(async () => undefined),
    };
    return channel;
  });
});

describe("useNotifications", () => {
  it("counts an unread notification once when the optimistic insert and the matching Realtime INSERT both arrive", async () => {
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(realtime.handler).not.toBeNull();

    const notif = mkNotif("n-1");
    chain.respondWith(
      { data: notif, error: null },
      { table: "notifications", method: "single" },
    );
    await act(async () => {
      await result.current.createNotification(notif as never);
    });

    // Optimistic path: one entry, +1.
    expect(result.current.notifications).toHaveLength(1);
    expect(result.current.notifications[0].id).toBe("n-1");
    expect(result.current.unreadCount).toBe(1);

    // Realtime delivers the same row: no duplicate entry, no +2.
    act(() => {
      realtime.handler!({ new: notif });
    });
    expect(result.current.notifications).toHaveLength(1);
    expect(result.current.notifications[0].id).toBe("n-1");
    expect(result.current.unreadCount).toBe(1);
  });

  it("counts a different Realtime INSERT on top of the first one", async () => {
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => {
      realtime.handler!({ new: mkNotif("n-1") });
    });
    expect(result.current.notifications).toHaveLength(1);
    expect(result.current.unreadCount).toBe(1);

    act(() => {
      realtime.handler!({ new: mkNotif("n-2") });
    });
    expect(result.current.notifications).toHaveLength(2);
    expect(result.current.unreadCount).toBe(2);
  });

  it("does not increment the unread count for a read notification", async () => {
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => {
      realtime.handler!({ new: mkNotif("n-1", true) });
    });
    expect(result.current.notifications).toHaveLength(1);
    expect(result.current.unreadCount).toBe(0);
  });
});
