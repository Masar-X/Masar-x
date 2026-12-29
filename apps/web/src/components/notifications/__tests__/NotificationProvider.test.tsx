// Issue #545: the "Enable notifications" prompt must only reach signed-in
// students. Guests have no account to tie notifications to and should never
// be interrupted with a permission request.
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextIntlMockFactory } from "@/test/mocks/next-intl";

vi.mock("next-intl", () => nextIntlMockFactory());

const authState: { user: { id: string } | null } = { user: null };

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => authState,
}));

vi.mock("@/lib/sw-register", () => ({
  registerServiceWorker: vi.fn(),
}));

import { NotificationProvider } from "../NotificationProvider";
import { NotificationPrompt } from "../NotificationPrompt";

const PROMPT_TITLE = "notifications.promptTitle";
const DEFER_MS = 20_000;

function setNotificationPermission(permission: NotificationPermission) {
  class MockNotification {
    static permission = permission;
    static requestPermission = vi.fn().mockResolvedValue("granted");
  }
  vi.stubGlobal("Notification", MockNotification);
}

function renderPrompt() {
  return render(
    <NotificationProvider>
      <NotificationPrompt />
    </NotificationProvider>,
  );
}

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

beforeEach(() => {
  localStorage.clear();
  authState.user = null;
  setNotificationPermission("default");
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("NotificationProvider prompt audience (issue #545)", () => {
  it("never shows the prompt to a guest, even after the deferral", () => {
    renderPrompt();

    advance(DEFER_MS * 3);

    expect(screen.queryByText(PROMPT_TITLE)).toBeNull();
  });

  it("shows the prompt to a signed-in student after the deferral", () => {
    authState.user = { id: "student-1" };
    renderPrompt();

    expect(screen.queryByText(PROMPT_TITLE)).toBeNull();
    advance(DEFER_MS);

    expect(screen.getByText(PROMPT_TITLE)).toBeDefined();
  });

  it("keeps respecting a previous dismissal for signed-in students", () => {
    authState.user = { id: "student-1" };
    localStorage.setItem("notification-prompt-dismissed", "true");
    renderPrompt();

    advance(DEFER_MS * 2);

    expect(screen.queryByText(PROMPT_TITLE)).toBeNull();
  });

  it("does not prompt a signed-in student who already granted permission", () => {
    authState.user = { id: "student-1" };
    setNotificationPermission("granted");
    renderPrompt();

    advance(DEFER_MS * 2);

    expect(screen.queryByText(PROMPT_TITLE)).toBeNull();
  });
});
