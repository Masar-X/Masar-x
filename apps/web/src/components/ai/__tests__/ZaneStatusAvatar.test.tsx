import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { nextIntlMockFactory } from "@/test/mocks/next-intl";

type DragHandler = (
  event: MouseEvent | TouchEvent | PointerEvent,
  info: { offset: { x: number; y: number }; velocity: { x: number; y: number } },
) => void;

const motionState = vi.hoisted(() => ({
  reducedMotion: false,
  lastProps: null as Record<string, unknown> | null,
}));

vi.mock("framer-motion", async () => {
  const React = await import("react");
  return {
    useReducedMotion: () => motionState.reducedMotion,
    motion: {
      div: ({
        children,
        drag,
        dragMomentum,
        dragElastic,
        dragConstraints,
        animate,
        transition,
        onDragStart,
        onDragEnd,
        ...rest
      }: Record<string, unknown> & { children?: React.ReactNode }) => {
        motionState.lastProps = {
          drag,
          dragMomentum,
          dragElastic,
          dragConstraints,
          animate,
          transition,
          onDragStart,
          onDragEnd,
        };
        return React.createElement("div", rest, children);
      },
    },
  };
});

vi.mock("next-intl", () => nextIntlMockFactory());

import {
  ZaneStatusAvatar,
  resolveZaneDockTarget,
} from "../ZaneStatusAvatar";

// Silence jsdom's "not implemented" media noise (the child avatar
// auto-plays the active clip on mount).
beforeEach(() => {
  motionState.reducedMotion = false;
  motionState.lastProps = null;
  Object.defineProperty(window, "innerWidth", { value: 390, configurable: true });
  Object.defineProperty(window, "innerHeight", { value: 700, configurable: true });
  vi.spyOn(window.HTMLMediaElement.prototype, "play").mockImplementation(
    () => Promise.resolve(),
  );
  vi.spyOn(window.HTMLMediaElement.prototype, "pause").mockImplementation(
    () => undefined,
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

function videos(container: HTMLElement) {
  return Array.from(container.querySelectorAll("video"));
}

function triggerDragEnd(
  offset: { x: number; y: number },
  velocity: { x: number; y: number } = { x: 0, y: 0 },
) {
  const onDragEnd = motionState.lastProps?.onDragEnd as DragHandler | undefined;
  expect(onDragEnd).toBeTypeOf("function");
  act(() => {
    onDragEnd?.({} as PointerEvent, { offset, velocity });
  });
}

describe("ZaneStatusAvatar (spec 048 / 061)", () => {
  it("renders a compact h-12 w-12 floating avatar with emerald idle dot, ZANE badge, and accessible label across viewports", () => {
    const { container } = render(<ZaneStatusAvatar status="idle" />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("pointer-events-none");
    expect(root.className).not.toContain("lg:hidden");

    const draggable = screen.getByTestId("zane-status-avatar");
    expect(draggable.className).toContain("pointer-events-auto");
    expect(draggable.className).toContain("touch-none");
    expect(draggable.className).toContain("top-3");
    expect(draggable).toHaveAttribute("data-dock-state", "top-center");

    // Compact 48x48 circular avatar with compact ZANE badge underneath
    const avatar = draggable.querySelector("video")?.parentElement as HTMLElement | null;
    expect(avatar?.className).toContain("h-12");
    expect(avatar?.className).toContain("w-12");
    expect(draggable.querySelector(".rounded-2xl")).toBeNull();
    const badge = screen.getByTestId("zane-status-badge");
    expect(badge).toHaveTextContent("aiAssistant.assistantName");

    // Status dot: emerald when idle
    const dot = screen.getByTestId("zane-status-dot");
    expect(dot.className).toContain("bg-emerald-500");
    expect(dot.className).not.toContain("animate-pulse");

    // Accessible button label carries name + idle status
    const button = screen.getByRole("button");
    expect(button).toHaveAttribute(
      "aria-label",
      "aiAssistant.assistantName - aiAssistant.statusConnected",
    );

    // Two crossfaded clips; idle visible
    const els = videos(container);
    expect(els).toHaveLength(2);
    expect(
      els.find((el) => el.getAttribute("src")?.includes("zane-idle-face.mp4"))?.style.opacity,
    ).toBe("1");

    // Framer Motion drag settings
    expect(motionState.lastProps?.drag).toBe(true);
    expect(motionState.lastProps?.dragMomentum).toBe(false);
  });

  it("shows a pulsing cyan status dot and working label while loading", () => {
    const { container } = render(<ZaneStatusAvatar status="working" />);
    const dot = screen.getByTestId("zane-status-dot");
    expect(dot.className).toContain("bg-cyan-400");
    expect(dot.className).toContain("animate-pulse");

    const button = screen.getByRole("button");
    expect(button).toHaveAttribute(
      "aria-label",
      "aiAssistant.assistantName - aiAssistant.statusWorking",
    );

    const els = videos(container);
    expect(
      els.find((el) => el.getAttribute("src")?.includes("zane-typing-close.mp4"))?.style.opacity,
    ).toBe("1");
  });

  it("snaps to left/right edge on moderate drag and peeks + tap-restores past the edge threshold", () => {
    render(<ZaneStatusAvatar status="idle" />);
    const draggable = screen.getByTestId("zane-status-avatar");

    // Moderate drag left -> snaps to "left"
    triggerDragEnd({ x: -100, y: 80 });
    expect(draggable).toHaveAttribute("data-dock-state", "left");
    expect(screen.queryByTestId("zane-peek-handle")).toBeNull();

    // Drag further past left edge -> enters "peek-left" (badge hides while peeked)
    triggerDragEnd({ x: -120, y: 10 });
    expect(draggable).toHaveAttribute("data-dock-state", "peek-left");
    expect(screen.getByTestId("zane-peek-handle")).toBeInTheDocument();
    expect(screen.queryByTestId("zane-status-badge")).toBeNull();

    // Accessible label switches to localized restore label while peeked
    const button = screen.getByRole("button");
    expect(button).toHaveAttribute("aria-label", "aiAssistant.showZaneAvatar");

    // Tapping/clicking restores into view ("left")
    fireEvent.click(button);
    expect(draggable).toHaveAttribute("data-dock-state", "left");
    expect(screen.queryByTestId("zane-peek-handle")).toBeNull();
    expect(screen.getByTestId("zane-status-badge")).toBeInTheDocument();
    expect(button).toHaveAttribute(
      "aria-label",
      "aiAssistant.assistantName - aiAssistant.statusConnected",
    );

    // Dragging past right edge -> enters "peek-right" and click restores to "right"
    triggerDragEnd({ x: 360, y: 0 });
    expect(draggable).toHaveAttribute("data-dock-state", "peek-right");
    expect(screen.getByTestId("zane-peek-handle")).toBeInTheDocument();
    fireEvent.click(button);
    expect(draggable).toHaveAttribute("data-dock-state", "right");
  });

  it("uses instant transition and disables pulse when useReducedMotion is enabled", () => {
    motionState.reducedMotion = true;
    render(<ZaneStatusAvatar status="working" />);
    expect(motionState.lastProps?.transition).toEqual({ duration: 0 });
    const dot = screen.getByTestId("zane-status-dot");
    expect(dot.className).toContain("bg-cyan-400");
    expect(dot.className).not.toContain("animate-pulse");
  });

  it("clamps vertical Y inside viewport and returns to top-center when dropped near top center", () => {
    const center = resolveZaneDockTarget({
      currentX: 0,
      currentY: 0,
      offsetX: 15,
      offsetY: 20,
      velocityX: 0,
      boundsWidth: 390,
      boundsHeight: 700,
    });
    expect(center).toEqual({ dock: "top-center", y: 0 });

    const clamped = resolveZaneDockTarget({
      currentX: 0,
      currentY: 0,
      offsetX: 110,
      offsetY: 2000,
      velocityX: 0,
      boundsWidth: 390,
      boundsHeight: 700,
    });
    expect(clamped.dock).toBe("right");
    expect(clamped.y).toBe(624);
  });
});
