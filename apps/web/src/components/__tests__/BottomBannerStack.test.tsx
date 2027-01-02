// Issues #447 and #503: the PWA install banner and the notifications-permission
// banner share one fixed bottom stack (#447). Since #503 the stack shows one
// banner at a time, and publishes its height as a CSS variable so that
// bottom-pinned content (the chat composer) can stay clear of it instead of
// being covered.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextIntlMockFactory } from "@/test/mocks/next-intl";

vi.mock("next-intl", () => nextIntlMockFactory());

// The provider's 20s deferral is not what this suite is about; the banners
// overlapped once the notifications banner was simply visible.
vi.mock("@/components/notifications/NotificationProvider", () => ({
  useBrowserNotifications: () => ({
    showNotificationPrompt: true,
    requestPermission: vi.fn(),
    dismissPrompt: vi.fn(),
    isSupported: true,
  }),
}));

import { BottomBannerStack } from "../BottomBannerStack";
import { BOTTOM_BANNER_STACK_HEIGHT_VAR } from "@/lib/bannerStackHeight";

const INSTALL_TITLE = "pwa.title";
const NOTIFICATIONS_TITLE = "notifications.promptTitle";

// Issue #569: the install card is gated to phones. jsdom's own UA is a
// desktop one, so the suites that exercise the card stub an Android UA.
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const WINDOWS_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

function stubUserAgent(ua: string) {
  return vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(ua);
}

/** jsdom has no ResizeObserver; this one lets a test push a height in. */
class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  private callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    FakeResizeObserver.instances.push(this);
  }

  observe() {}
  unobserve() {}
  disconnect() {}

  emit(height: number) {
    this.callback(
      [{ contentRect: { height } } as unknown as ResizeObserverEntry],
      this as unknown as ResizeObserver,
    );
  }
}

/** Fire the event Chromium emits on a PWA-eligible page. */
function fireInstallPrompt() {
  act(() => {
    window.dispatchEvent(new Event("beforeinstallprompt"));
  });
}

function stack() {
  return screen.getByTestId("bottom-banner-stack");
}

/** The direct child of the stack that holds `node`, i.e. one banner root. */
function bannerRootOf(node: HTMLElement) {
  let current: HTMLElement = node;
  while (current.parentElement && current.parentElement !== stack()) {
    current = current.parentElement;
  }
  return current;
}

function renderStack() {
  render(<BottomBannerStack />);
  fireInstallPrompt();
}

beforeEach(() => {
  localStorage.clear();
  FakeResizeObserver.instances = [];
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  // Issue #569: the install card only exists on phones.
  stubUserAgent(ANDROID_UA);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.style.removeProperty(BOTTOM_BANNER_STACK_HEIGHT_VAR);
});

describe("BottomBannerStack (issues #447, #503)", () => {
  it("shows the install banner alone while it owns the slot", () => {
    renderStack();

    expect(screen.getByText(INSTALL_TITLE)).toBeDefined();
    // #503: the notifications card no longer queues up behind it, so the two
    // never stack into a taller block over the page.
    expect(screen.queryByText(NOTIFICATIONS_TITLE)).toBeNull();
  });

  it("hands the slot to the notifications banner once the install card is dismissed", () => {
    renderStack();

    fireEvent.click(screen.getByText("pwa.later"));

    expect(screen.queryByText(INSTALL_TITLE)).toBeNull();
    const notificationsRoot = bannerRootOf(screen.getByText(NOTIFICATIONS_TITLE));
    expect(notificationsRoot.parentElement).toBe(stack());
  });

  it("shows the notifications banner straight away when no install prompt is available", () => {
    render(<BottomBannerStack />);

    expect(screen.queryByText(INSTALL_TITLE)).toBeNull();
    expect(screen.getByText(NOTIFICATIONS_TITLE)).toBeDefined();
  });

  it("keeps all fixed positioning in the stack, so the banners cannot overlap", () => {
    renderStack();

    const container = stack();
    expect(container.className).toMatch(/\bfixed\b/);
    expect(container.className).toMatch(/\bbottom-4\b/);
    expect(container.className).toMatch(/\bz-50\b/);

    // The stack is the only fixed element in the subtree.
    expect(container.querySelectorAll(".fixed")).toHaveLength(0);

    // Neither banner offsets or layers itself, whichever one is showing.
    const installRoot = bannerRootOf(screen.getByText(INSTALL_TITLE));
    expect(installRoot.className).not.toMatch(/\bfixed\b/);
    expect(installRoot.className).not.toMatch(/\bbottom-\d/);
    expect(installRoot.className).not.toMatch(/\bz-\d/);
    expect(installRoot.className).toMatch(/\bw-full\b/);

    fireEvent.click(screen.getByText("pwa.later"));

    const notificationsRoot = bannerRootOf(screen.getByText(NOTIFICATIONS_TITLE));
    expect(notificationsRoot.className).not.toMatch(/\bfixed\b/);
    expect(notificationsRoot.className).not.toMatch(/\bbottom-\d/);
    expect(notificationsRoot.className).not.toMatch(/\bz-\d/);
    expect(notificationsRoot.className).toMatch(/\bw-full\b/);
  });

  it("publishes its height for bottom-pinned content and clears it on unmount", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      height: 120,
    } as DOMRect);

    const { unmount } = render(<BottomBannerStack />);
    fireInstallPrompt();

    // #503: the composer reads this to reserve the stack's space.
    expect(
      document.documentElement.style.getPropertyValue(
        BOTTOM_BANNER_STACK_HEIGHT_VAR,
      ),
    ).toBe("120px");

    act(() => {
      FakeResizeObserver.instances[
        FakeResizeObserver.instances.length - 1
      ]?.emit(148);
    });
    expect(
      document.documentElement.style.getPropertyValue(
        BOTTOM_BANNER_STACK_HEIGHT_VAR,
      ),
    ).toBe("148px");

    unmount();
    expect(
      document.documentElement.style.getPropertyValue(
        BOTTOM_BANNER_STACK_HEIGHT_VAR,
      ),
    ).toBe("");
  });
});

describe("install-card platform gating (issue #569)", () => {
  it("shows the install card on a phone", () => {
    stubUserAgent(ANDROID_UA);
    renderStack();

    expect(screen.getByText(INSTALL_TITLE)).toBeDefined();
  });

  it("suppresses the install card on desktop and swallows the native prompt", () => {
    stubUserAgent(WINDOWS_UA);
    render(<BottomBannerStack />);

    const event = new Event("beforeinstallprompt", { cancelable: true });
    act(() => {
      window.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(true);
    expect(screen.queryByText(INSTALL_TITLE)).toBeNull();
    // With no install card in the slot, the notifications card owns it.
    expect(screen.getByText(NOTIFICATIONS_TITLE)).toBeDefined();
  });
});
