"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Globe, Moon, Settings, Sun } from "lucide-react";
import { useTranslations } from "next-intl";

import { useTheme } from "@/contexts/ThemeContext";
import { useSwitchLocale } from "@/hooks/useSwitchLocale";

/**
 * One settings control for the sidenav footer (owner request 2026-11-29):
 * a single gear button whose popover holds the theme toggle and the
 * language switch, replacing the two separate footer buttons. The mobile
 * drawer keeps its labeled rows (MobileNav) — a nested menu there would
 * read worse.
 *
 * The rail's <aside> is overflow-hidden for its width transition and carries
 * its own z-index, so a panel rendered inside it is trapped in the rail's
 * stacking context and the bottom banner stack (z-50) paints over it. The
 * panel is therefore portalled to document.body: its fixed coordinates are
 * still captured at open time, and the click-outside check covers both the
 * trigger wrapper and the portalled panel. Menu pattern mirrors
 * AdminTopbar's hand-rolled menus (no Radix dropdown in the dependency set).
 */
export function SettingsMenu() {
  const tCommon = useTranslations("common");
  const tTheme = useTranslations("theme");
  const { theme, toggleTheme } = useTheme();
  const switchLocale = useSwitchLocale();
  const [open, setOpen] = useState(false);
  const [panelPos, setPanelPos] = useState<{
    bottom: number;
    inlineStart: number;
    rtl: boolean;
  } | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (wrapperRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const openMenu = () => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (rect) {
      const rtl =
        getComputedStyle(document.documentElement).direction === "rtl";
      setPanelPos({
        // Open above the trigger: the footer sits at the viewport bottom.
        bottom: window.innerHeight - rect.top + 8,
        inlineStart: rtl ? window.innerWidth - rect.right : rect.left,
        rtl,
      });
    }
    setOpen(true);
  };

  const isDark = theme === "dark";
  const themeLabel = isDark ? tTheme("enableLight") : tTheme("enableDark");

  const menuItemClass =
    "flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium whitespace-nowrap text-slate-600 dark:text-slate-300 outline-hidden transition-colors hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b82f6]";

  return (
    <div ref={wrapperRef}>
      <button
        type="button"
        onClick={openMenu}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={tCommon("settings")}
        title={tCommon("settings")}
        className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/70 dark:hover:bg-white/5 transition-all duration-200 focus:outline-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b82f6]"
      >
        <Settings className="w-4 h-4" />
      </button>

      {open && panelPos && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={panelRef}
              role="menu"
              aria-label={tCommon("settings")}
              className="fixed z-popover w-60 overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-950 p-1.5 shadow-lg"
              style={
                panelPos.rtl
                  ? { bottom: panelPos.bottom, right: panelPos.inlineStart }
                  : { bottom: panelPos.bottom, left: panelPos.inlineStart }
              }
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  toggleTheme();
                  setOpen(false);
                }}
                className={menuItemClass}
              >
                {isDark ? (
                  <Sun className="w-4 h-4" />
                ) : (
                  <Moon className="w-4 h-4" />
                )}
                {themeLabel}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  switchLocale();
                }}
                className={menuItemClass}
              >
                <Globe className="w-4 h-4" />
                {tCommon("changeLanguageAriaLabel")}
              </button>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
