import { describe, expect, it, vi } from "vitest";
import { act, render, renderHook } from "@testing-library/react";
import { useState } from "react";
import type { Conversation } from "@/types/database";
import {
  ZaneSidebarProvider,
  useRegisterZaneSidebar,
  useZaneSidebar,
  type ZaneSidebarRegistration,
} from "../ZaneSidebarContext";

const sampleConversation: Conversation = {
  id: "c-1",
  user_id: "u-1",
  mode: "cs_assistant",
  title: "Binary Trees",
  created_at: "2026-11-01T00:00:00.000Z",
  updated_at: "2026-11-01T01:00:00.000Z",
};

const makeRegistration = (
  overrides: Partial<ZaneSidebarRegistration> = {},
): ZaneSidebarRegistration => ({
  status: "idle",
  isSignedIn: true,
  conversations: [sampleConversation],
  activeId: "c-1",
  loading: false,
  hasMore: false,
  loadMore: vi.fn(),
  refresh: vi.fn(),
  onSwitch: vi.fn(),
  onDelete: vi.fn(),
  onRename: vi.fn(async () => true),
  onNewChat: vi.fn(),
  ...overrides,
});

describe("ZaneSidebarContext (spec 067)", () => {
  it("returns safe inactive defaults outside ZaneSidebarProvider", async () => {
    const { result } = renderHook(() => useZaneSidebar());
    expect(result.current.isAssistantActive).toBe(false);
    expect(result.current.status).toBe("idle");
    expect(result.current.isSignedIn).toBe(false);
    expect(result.current.conversations).toEqual([]);
    expect(result.current.activeId).toBeNull();
    expect(await result.current.onRename("c-1", "test")).toBe(false);
    expect(() => result.current.onNewChat()).not.toThrow();
  });

  it("activates on registration, keeps callback identities stable, and resets on unmount", async () => {
    const firstOnSwitch = vi.fn();
    const secondOnSwitch = vi.fn();
    const firstOnRename = vi.fn(async () => true);
    const secondOnRename = vi.fn(async () => false);
    const conversations = [sampleConversation];

    let consumerRenderCount = 0;
    let latestConsumer!: ReturnType<typeof useZaneSidebar>;

    function Consumer() {
      consumerRenderCount += 1;
      latestConsumer = useZaneSidebar();
      return <div data-testid="status">{latestConsumer.status}</div>;
    }

    function Producer({
      mounted,
      reg,
    }: {
      mounted: boolean;
      reg: ZaneSidebarRegistration;
    }) {
      if (!mounted) return null;
      return <ProducerInner reg={reg} />;
    }

    function ProducerInner({ reg }: { reg: ZaneSidebarRegistration }) {
      useRegisterZaneSidebar(reg);
      return null;
    }

    const reg1 = makeRegistration({
      conversations,
      onSwitch: firstOnSwitch,
      onRename: firstOnRename,
    });

    const { rerender } = render(
      <ZaneSidebarProvider>
        <Consumer />
        <Producer mounted reg={reg1} />
      </ZaneSidebarProvider>,
    );

    expect(latestConsumer.isAssistantActive).toBe(true);
    expect(latestConsumer.conversations).toBe(conversations);
    expect(latestConsumer.activeId).toBe("c-1");

    const initialSwitchRef = latestConsumer.onSwitch;
    const initialRenameRef = latestConsumer.onRename;
    const rendersAfterMount = consumerRenderCount;

    // Re-register with identical state fields but brand-new callback closures:
    // the consumer should NOT re-render, and invoking the stable callback
    // must reach the latest closure.
    const reg2 = makeRegistration({
      conversations,
      onSwitch: secondOnSwitch,
      onRename: secondOnRename,
    });
    rerender(
      <ZaneSidebarProvider>
        <Consumer />
        <Producer mounted reg={reg2} />
      </ZaneSidebarProvider>,
    );

    expect(latestConsumer.onSwitch).toBe(initialSwitchRef);
    expect(latestConsumer.onRename).toBe(initialRenameRef);
    // Consumer rerendered once from test's own rerender(<ZaneSidebarProvider>),
    // NOT from a redundant provider state update.
    expect(consumerRenderCount).toBe(rendersAfterMount + 1);

    await act(async () => {
      await latestConsumer.onSwitch("c-2");
    });
    expect(firstOnSwitch).not.toHaveBeenCalled();
    expect(secondOnSwitch).toHaveBeenCalledWith("c-2");

    const renamed = await latestConsumer.onRename("c-1", "New Title");
    expect(renamed).toBe(false);
    expect(secondOnRename).toHaveBeenCalledWith("c-1", "New Title");

    // Unmount producer -> context resets cleanly to inactive.
    rerender(
      <ZaneSidebarProvider>
        <Consumer />
        <Producer mounted={false} reg={reg2} />
      </ZaneSidebarProvider>,
    );
    expect(latestConsumer.isAssistantActive).toBe(false);
    expect(latestConsumer.conversations).toEqual([]);
    expect(latestConsumer.activeId).toBeNull();
  });

  it("does not re-render consumer when producer re-renders with unrelated local state", () => {
    const conversations = [sampleConversation];
    const consumerRenders = vi.fn();
    let bumpTyping!: () => void;

    function Consumer() {
      const ctx = useZaneSidebar();
      consumerRenders(ctx.isAssistantActive);
      return null;
    }

    function TypingProducer() {
      const [draft, setDraft] = useState(0);
      bumpTyping = () => setDraft((n) => n + 1);
      useRegisterZaneSidebar(
        makeRegistration({
          conversations,
          onNewChat: () => void draft,
        }),
      );
      return null;
    }

    render(
      <ZaneSidebarProvider>
        <Consumer />
        <TypingProducer />
      </ZaneSidebarProvider>,
    );

    const callsAfterActivate = consumerRenders.mock.calls.length;
    act(() => bumpTyping());
    act(() => bumpTyping());
    act(() => bumpTyping());

    expect(consumerRenders.mock.calls.length).toBe(callsAfterActivate);
  });
});
