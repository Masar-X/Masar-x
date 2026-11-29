// Owner request 2026-11-29: the sidenav footer's theme + language buttons
// merged into one gear-triggered popover. Behavioral coverage: open/close
// (gear, Escape, outside pointerdown), the theme action wiring, the
// language action wiring, and the dark-state label flip.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setMockIntlLocale, nextIntlMockFactory } from "@/test/mocks/next-intl";

const menuState = vi.hoisted(() => ({
  theme: "light" as "light" | "dark",
  toggleTheme: undefined as unknown as ReturnType<typeof vi.fn>,
  switchLocale: undefined as unknown as ReturnType<typeof vi.fn>,
}));

vi.mock("@/contexts/ThemeContext", () => ({
  useTheme: () => ({
    theme: menuState.theme,
    toggleTheme: menuState.toggleTheme,
  }),
}));

vi.mock("@/hooks/useSwitchLocale", () => ({
  useSwitchLocale: () => menuState.switchLocale,
}));

vi.mock("next-intl", () => nextIntlMockFactory());

import { SettingsMenu } from "../SettingsMenu";

beforeEach(() => {
  setMockIntlLocale("en");
  menuState.theme = "light";
  menuState.toggleTheme = vi.fn();
  menuState.switchLocale = vi.fn();
});

describe("SettingsMenu", () => {
  it("opens a popover from the gear holding the theme and language actions", async () => {
    const user = userEvent.setup();
    render(<SettingsMenu />);

    const trigger = screen.getByRole("button", { name: "common.settings" });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByRole("menu", { name: "common.settings" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: "theme.enableDark" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: "common.changeLanguageAriaLabel" }),
    ).toBeInTheDocument();
  });

  it("choosing the theme action toggles the theme and closes the menu", async () => {
    const user = userEvent.setup();
    render(<SettingsMenu />);
    await user.click(screen.getByRole("button", { name: "common.settings" }));

    await user.click(screen.getByRole("menuitem", { name: "theme.enableDark" }));
    expect(menuState.toggleTheme).toHaveBeenCalledTimes(1);
    expect(menuState.switchLocale).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("choosing the language action switches the locale and closes the menu", async () => {
    const user = userEvent.setup();
    render(<SettingsMenu />);
    await user.click(screen.getByRole("button", { name: "common.settings" }));

    await user.click(
      screen.getByRole("menuitem", { name: "common.changeLanguageAriaLabel" }),
    );
    expect(menuState.switchLocale).toHaveBeenCalledTimes(1);
    expect(menuState.toggleTheme).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("Escape closes the menu without firing the actions", async () => {
    const user = userEvent.setup();
    render(<SettingsMenu />);
    await user.click(screen.getByRole("button", { name: "common.settings" }));
    expect(screen.getByRole("menu")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(menuState.toggleTheme).not.toHaveBeenCalled();
    expect(menuState.switchLocale).not.toHaveBeenCalled();
  });

  it("a pointerdown outside the wrapper closes the menu", async () => {
    const user = userEvent.setup();
    render(<SettingsMenu />);
    await user.click(screen.getByRole("button", { name: "common.settings" }));
    expect(screen.getByRole("menu")).toBeInTheDocument();

    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("dark theme flips the theme row label to enableLight", async () => {
    menuState.theme = "dark";
    const user = userEvent.setup();
    render(<SettingsMenu />);
    await user.click(screen.getByRole("button", { name: "common.settings" }));

    expect(
      screen.getByRole("menuitem", { name: "theme.enableLight" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: "theme.enableDark" }),
    ).not.toBeInTheDocument();
  });
});
