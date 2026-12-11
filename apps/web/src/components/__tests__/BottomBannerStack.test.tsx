// Issue #447: the PWA install banner and the notifications-permission banner
// used to position themselves independently (`fixed bottom-4 ... z-50` vs
// `fixed bottom-20 ... z-40`), so the install card painted over the
// notifications card whenever both were visible. They now share one fixed
// bottom stack, and this suite pins that: a single fixed wrapper owns the
// bottom anchor, both messages are on screen at the same time, and neither
// banner positions itself.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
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

const INSTALL_TITLE = "pwa.title";
const NOTIFICATIONS_TITLE = "notifications.promptTitle";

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
});

describe("BottomBannerStack (issue #447)", () => {
  it("shows both banners at once inside a single fixed stack", () => {
    renderStack();

    const installRoot = bannerRootOf(screen.getByText(INSTALL_TITLE));
    const notificationsRoot = bannerRootOf(screen.getByText(NOTIFICATIONS_TITLE));

    // Both messages are on screen together: neither banner replaces the other.
    expect(installRoot).not.toBe(notificationsRoot);
    expect(installRoot.parentElement).toBe(stack());
    expect(notificationsRoot.parentElement).toBe(stack());
  });

  it("keeps all fixed positioning in the stack, so the banners cannot overlap", () => {
    renderStack();

    const container = stack();
    expect(container.className).toMatch(/\bfixed\b/);
    expect(container.className).toMatch(/\bbottom-4\b/);
    expect(container.className).toMatch(/\bz-50\b/);

    // The stack is the only fixed element in the subtree.
    expect(container.querySelectorAll(".fixed")).toHaveLength(0);

    // No banner offsets or layers itself any more.
    for (const title of [INSTALL_TITLE, NOTIFICATIONS_TITLE]) {
      const root = bannerRootOf(screen.getByText(title));
      expect(root.className).not.toMatch(/\bfixed\b/);
      expect(root.className).not.toMatch(/\bbottom-\d/);
      expect(root.className).not.toMatch(/\bz-\d/);
      expect(root.className).toMatch(/\bw-full\b/);
    }
  });

  it("keeps the notifications banner above the install banner", () => {
    renderStack();

    // Precedence: notifications first (upper slot), install last (bottom
    // anchor), so the install card does not move when the deferred
    // notifications prompt appears.
    const container = stack();
    expect(container.firstElementChild).toBe(
      bannerRootOf(screen.getByText(NOTIFICATIONS_TITLE)),
    );
    expect(container.lastElementChild).toBe(
      bannerRootOf(screen.getByText(INSTALL_TITLE)),
    );
  });

  it("does not take the notifications banner down with the install banner", () => {
    renderStack();

    fireEvent.click(screen.getByText("pwa.later"));

    expect(screen.queryByText(INSTALL_TITLE)).toBeNull();
    expect(screen.getByText(NOTIFICATIONS_TITLE)).toBeDefined();
  });
});
