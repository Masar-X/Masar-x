import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { nextIntlMockFactory } from "@/test/mocks/next-intl";
import type { Conversation } from "@/types/database";
import type { ZaneSidebarRegistration } from "@/contexts/ZaneSidebarContext";

const { confirmToastMock, pushMock, toastErrorMock } = vi.hoisted(() => ({
  confirmToastMock: vi.fn(),
  pushMock: vi.fn(),
  toastErrorMock: vi.fn(),
}));

vi.mock("@/lib/confirmToast", () => ({ confirmToast: confirmToastMock }));
vi.mock("@/navigation", () => ({ useRouter: () => ({ push: pushMock }) }));
vi.mock("sonner", () => ({ toast: { error: toastErrorMock } }));
vi.mock("next-intl", () => nextIntlMockFactory());
vi.mock("@/components/DynamicLogo", () => ({
  DynamicLogo: ({ variant }: { variant?: string }) => (
    <span data-testid={`logo-${variant ?? "lockup"}`} />
  ),
}));
vi.mock("@/contexts/ThemeContext", () => ({
  useTheme: () => ({ theme: "light", toggleTheme: vi.fn() }),
}));
vi.mock("@/hooks/useSwitchLocale", () => ({
  useSwitchLocale: () => vi.fn(),
}));
vi.mock("@/components/header/UserMenu", () => ({ UserMenu: () => <div /> }));

import {
  ZaneSidebarProvider,
  useRegisterZaneSidebar,
} from "@/contexts/ZaneSidebarContext";
import { ZaneNavSubmenu } from "../ZaneNavSubmenu";
import { SideNav } from "../SideNav";

const mkConv = (i: number, over: Partial<Conversation> = {}): Conversation =>
  ({
    id: `c-${i}`,
    user_id: "u-1",
    mode: "cs_assistant",
    title: `Conversation ${i}`,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-02T00:00:00.000Z",
    ...over,
  }) as Conversation;

function Registrar({
  registration,
}: {
  registration: ZaneSidebarRegistration;
}) {
  useRegisterZaneSidebar(registration);
  return null;
}

function makeRegistration(
  overrides: Partial<ZaneSidebarRegistration> = {},
): ZaneSidebarRegistration {
  return {
    status: "idle",
    isSignedIn: true,
    conversations: [mkConv(1), mkConv(2), mkConv(3, { title: null })],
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
  };
}

function renderSubmenu(
  overrides: Partial<ZaneSidebarRegistration> = {},
  onAfterSelect?: () => void,
) {
  const reg = makeRegistration(overrides);
  const view = render(
    <ZaneSidebarProvider>
      <Registrar registration={reg} />
      <ZaneNavSubmenu onAfterSelect={onAfterSelect} />
    </ZaneSidebarProvider>,
  );
  return { ...view, reg };
}

beforeEach(() => {
  confirmToastMock.mockReset();
  pushMock.mockReset();
  toastErrorMock.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ZaneNavSubmenu (spec 067)", () => {
  it("renders conversation titles with dir=auto and noTitle fallback", () => {
    renderSubmenu();
    const firstTitle = screen.getByText("Conversation 1");
    expect(firstTitle).toBeInTheDocument();
    expect(firstTitle).toHaveAttribute("dir", "auto");
    expect(screen.getByText("aiAssistant.noTitle")).toBeInTheDocument();
  });

  it("highlights the active conversation with aria-current=true", () => {
    renderSubmenu();
    expect(
      screen.getByRole("button", { name: "Conversation 1" }),
    ).toHaveAttribute("aria-current", "true");
    expect(
      screen.getByRole("button", { name: "Conversation 2" }),
    ).not.toHaveAttribute("aria-current");
  });

  it("switches conversation and calls onAfterSelect when a row is clicked", async () => {
    const onAfterSelect = vi.fn();
    const { reg } = renderSubmenu({}, onAfterSelect);
    fireEvent.click(screen.getByRole("button", { name: "Conversation 2" }));
    expect(reg.onSwitch).toHaveBeenCalledWith("c-2");
    expect(onAfterSelect).toHaveBeenCalledTimes(1);
  });

  it("+ New chat starts a fresh chat, refreshes the list, and calls onAfterSelect", async () => {
    const onAfterSelect = vi.fn();
    const { reg } = renderSubmenu({}, onAfterSelect);
    fireEvent.click(screen.getByRole("button", { name: "aiAssistant.newChat" }));
    expect(reg.onNewChat).toHaveBeenCalledTimes(1);
    expect(onAfterSelect).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(reg.refresh).toHaveBeenCalledTimes(1));
  });

  it("renames inline via Enter and exits edit mode on success", async () => {
    const onRename = vi.fn(async () => true);
    renderSubmenu({ onRename });

    fireEvent.click(
      screen.getAllByRole("button", {
        name: "aiAssistant.conversationOptions",
      })[0],
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: "aiAssistant.renameConversation" }),
    );

    const input = screen.getByRole("textbox", {
      name: "aiAssistant.renamePlaceholder",
    }) as HTMLInputElement;
    expect(input.value).toBe("Conversation 1");
    expect(input.maxLength).toBe(60);

    fireEvent.change(input, { target: { value: "  Renamed Title  " } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() =>
      expect(onRename).toHaveBeenCalledWith("c-1", "Renamed Title"),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("textbox", {
          name: "aiAssistant.renamePlaceholder",
        }),
      ).not.toBeInTheDocument(),
    );
  });

  it("cancels inline rename on Escape without saving", () => {
    const onRename = vi.fn(async () => true);
    renderSubmenu({ onRename });

    fireEvent.click(
      screen.getAllByRole("button", {
        name: "aiAssistant.conversationOptions",
      })[0],
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: "aiAssistant.renameConversation" }),
    );

    const input = screen.getByRole("textbox", {
      name: "aiAssistant.renamePlaceholder",
    });
    fireEvent.change(input, { target: { value: "Should Not Save" } });
    fireEvent.keyDown(input, { key: "Escape" });

    expect(onRename).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("textbox", { name: "aiAssistant.renamePlaceholder" }),
    ).not.toBeInTheDocument();
  });

  it("saves via Save button and cancels via Cancel button", async () => {
    const onRename = vi.fn(async () => true);
    renderSubmenu({ onRename });

    // Open rename and cancel with button
    fireEvent.click(
      screen.getAllByRole("button", {
        name: "aiAssistant.conversationOptions",
      })[0],
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: "aiAssistant.renameConversation" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "aiAssistant.renameCancel" }),
    );
    expect(onRename).not.toHaveBeenCalled();

    // Open rename and save with button
    fireEvent.click(
      screen.getAllByRole("button", {
        name: "aiAssistant.conversationOptions",
      })[1],
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: "aiAssistant.renameConversation" }),
    );
    const input = screen.getByRole("textbox", {
      name: "aiAssistant.renamePlaceholder",
    });
    fireEvent.change(input, { target: { value: "Saved By Button" } });
    fireEvent.click(
      screen.getByRole("button", { name: "aiAssistant.renameSave" }),
    );

    await waitFor(() =>
      expect(onRename).toHaveBeenCalledWith("c-2", "Saved By Button"),
    );
  });

  it("shows error toast when rename fails", async () => {
    const onRename = vi.fn(async () => false);
    renderSubmenu({ onRename });

    fireEvent.click(
      screen.getAllByRole("button", {
        name: "aiAssistant.conversationOptions",
      })[0],
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: "aiAssistant.renameConversation" }),
    );
    const input = screen.getByRole("textbox", {
      name: "aiAssistant.renamePlaceholder",
    });
    fireEvent.change(input, { target: { value: "Will Fail" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() =>
      expect(toastErrorMock).toHaveBeenCalledWith("aiAssistant.renameFailed"),
    );
    expect(
      screen.getByRole("textbox", { name: "aiAssistant.renamePlaceholder" }),
    ).toBeInTheDocument();
  });

  it("delete asks confirmToast and deletes only when confirmed", async () => {
    confirmToastMock.mockResolvedValueOnce(true);
    const onDelete = vi.fn();
    renderSubmenu({ onDelete });

    fireEvent.click(
      screen.getAllByRole("button", {
        name: "aiAssistant.conversationOptions",
      })[0],
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: "aiAssistant.deleteConversation" }),
    );

    await waitFor(() => expect(onDelete).toHaveBeenCalledWith("c-1"));
    expect(confirmToastMock).toHaveBeenCalledWith(
      "aiAssistant.deleteConversationConfirm",
      {
        confirmLabel: "common.confirm",
        cancelLabel: "common.cancel",
      },
    );

    // Dismiss path
    confirmToastMock.mockResolvedValueOnce(false);
    fireEvent.click(
      screen.getAllByRole("button", {
        name: "aiAssistant.conversationOptions",
      })[1],
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: "aiAssistant.deleteConversation" }),
    );
    await waitFor(() => expect(confirmToastMock).toHaveBeenCalledTimes(2));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("renders guest sign-in CTA navigating to /login and calling onAfterSelect", () => {
    const onAfterSelect = vi.fn();
    renderSubmenu({ isSignedIn: false }, onAfterSelect);

    expect(screen.getByTestId("zane-submenu-guest")).toBeInTheDocument();
    expect(screen.queryByTestId("zane-submenu-list")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("aiAssistant.signInToSeeHistory"));
    expect(pushMock).toHaveBeenCalledWith("/login");
    expect(onAfterSelect).toHaveBeenCalledTimes(1);
  });

  it("renders loading skeleton when loading an empty list", () => {
    renderSubmenu({ conversations: [], loading: true });
    expect(screen.getByTestId("zane-submenu-loading")).toBeInTheDocument();
    expect(
      screen.getByText("aiAssistant.loadingConversations"),
    ).toBeInTheDocument();
  });

  it("renders empty state when signed in with zero conversations", () => {
    renderSubmenu({ conversations: [], loading: false });
    expect(screen.getByTestId("zane-submenu-empty")).toBeInTheDocument();
    expect(
      screen.getByText("aiAssistant.noConversations"),
    ).toBeInTheDocument();
  });

  it("triggers loadMore near bottom when hasMore is true", () => {
    const loadMore = vi.fn();
    renderSubmenu({ loadMore, hasMore: true });
    const list = screen.getByTestId("zane-submenu-list");
    Object.defineProperty(list, "scrollHeight", {
      value: 1000,
      configurable: true,
    });
    Object.defineProperty(list, "clientHeight", {
      value: 224,
      configurable: true,
    });
    Object.defineProperty(list, "scrollTop", { value: 0, configurable: true });
    fireEvent.scroll(list);
    expect(loadMore).not.toHaveBeenCalled();

    Object.defineProperty(list, "scrollTop", {
      value: 740,
      configurable: true,
    });
    fireEvent.scroll(list);
    expect(loadMore).toHaveBeenCalledTimes(1);
  });

  it("uses RTL-safe logical spacing and alignment classes", () => {
    const { container } = renderSubmenu();
    const html = container.innerHTML;
    expect(html).toContain("text-start");
    expect(html).toContain("ps-2");
    expect(html).toContain("pe-1");
    expect(html).not.toMatch(/\b(pl|pr|ml|mr|left|right|text-left|text-right)-/);
  });
});

describe("SideNav ZANE integration & aria-expanded contract", () => {
  const baseSideNavProps = {
    isMounted: true,
    expanded: false,
    onLogoActivate: vi.fn(),
    onCollapse: vi.fn(),
    items: [
      { key: "home", page: "home", label: "Home", isActive: () => true },
      {
        key: "assistant",
        page: "ai-assistant",
        label: "ZANE",
        isActive: () => false,
      },
    ],
    trwVisible: false,
    currentPage: "home",
    loading: false,
    user: null,
    authProfile: null,
    isAdmin: false,
    isAdminLoading: false,
    onNavigate: vi.fn(),
    onSignOut: vi.fn(),
    tNav: (k: string) => `nav.${k}`,
    tMobileNav: (k: string) => `mobileNav.${k}`,
  };

  it("keeps the logo as the aria-expanded toggle in both states beside the settings menu trigger (non-assistant routes)", () => {
    const onLogoActivate = vi.fn();
    const onCollapse = vi.fn();
    const { container, rerender } = render(
      <ZaneSidebarProvider>
        <SideNav
          {...baseSideNavProps}
          expanded={false}
          onLogoActivate={onLogoActivate}
          onCollapse={onCollapse}
        />
      </ZaneSidebarProvider>,
    );

    const aside = container.querySelector("aside")!;
    // The logo is THE expand/collapse toggle (e2e addresses it via
    // data-testid="sidenav-logo-toggle"); the settings gear carries its own
    // menu-state aria-expanded beside it — two toggles now, both legitimate.
    const logoCollapsed = aside.querySelector(
      'button[data-testid="sidenav-logo-toggle"]',
    )!;
    expect(logoCollapsed).toHaveAttribute("aria-expanded", "false");
    const toggles = aside.querySelectorAll("button[aria-expanded]");
    expect(toggles).toHaveLength(2);
    expect(toggles[1]).toHaveAttribute("aria-haspopup", "menu");

    rerender(
      <ZaneSidebarProvider>
        <SideNav
          {...baseSideNavProps}
          expanded={true}
          onLogoActivate={onLogoActivate}
          onCollapse={onCollapse}
        />
      </ZaneSidebarProvider>,
    );

    const logoExpanded = aside.querySelector(
      'button[data-testid="sidenav-logo-toggle"]',
    )!;
    expect(logoExpanded).toHaveAttribute("aria-expanded", "true");
    // The explicit PanelLeftClose button collapses immediately and carries
    // no aria-expanded — the logo is the single state source.
    fireEvent.click(screen.getByRole("button", { name: "nav.collapseSidebar" }));
    expect(onCollapse).toHaveBeenCalledTimes(1);
    expect(onLogoActivate).not.toHaveBeenCalled();

    fireEvent.click(logoExpanded);
    expect(onLogoActivate).toHaveBeenCalledTimes(1);
  });

  it("renders status dot in collapsed & expanded states and auto-expands ZaneNavSubmenu when expanded on /ai-assistant", () => {
    const reg = makeRegistration({ status: "working" });
    const { rerender } = render(
      <ZaneSidebarProvider>
        <Registrar registration={reg} />
        <SideNav {...baseSideNavProps} expanded={false} />
      </ZaneSidebarProvider>,
    );

    const dotCollapsed = screen.getByTestId("zane-sidenav-status-dot");
    expect(dotCollapsed.className).toContain("bg-cyan-400");
    expect(dotCollapsed.className).toContain("animate-pulse");
    expect(screen.queryByTestId("zane-nav-submenu")).not.toBeInTheDocument();

    rerender(
      <ZaneSidebarProvider>
        <Registrar registration={reg} />
        <SideNav {...baseSideNavProps} expanded={true} />
      </ZaneSidebarProvider>,
    );

    expect(screen.getByTestId("zane-sidenav-status-dot")).toBeInTheDocument();
    expect(screen.getByTestId("zane-nav-submenu")).toBeInTheDocument();

    // Accordion chevron toggles submenu independently
    const chevron = screen.getByRole("button", {
      name: "aiAssistant.toggleZaneChats",
    });
    expect(chevron).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(chevron);
    expect(chevron).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("zane-nav-submenu")).not.toBeInTheDocument();
  });
});
