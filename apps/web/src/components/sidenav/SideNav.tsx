"use client";

import { useEffect, useState } from "react";
import { BookOpen, ChevronDown, Globe, PanelLeftClose } from "lucide-react";
import { useTranslations } from "next-intl";

import { DynamicLogo } from "@/components/DynamicLogo";
import { UserMenu } from "@/components/header/UserMenu";
import { useZaneSidebar } from "@/contexts/ZaneSidebarContext";
import { SettingsMenu } from "./SettingsMenu";
import { FacultyBadge } from "./FacultyBadge";
import { NAV_ICONS } from "./navIcons";
import { ZaneNavSubmenu } from "./ZaneNavSubmenu";

interface NavItem {
  key: string;
  page: string;
  label: string;
  isActive: () => boolean;
}

interface SideNavProps {
  isMounted: boolean;
  /** Expanded shows the MASARX wordmark + link labels; collapsed is icon rail. */
  expanded: boolean;
  /**
   * Logo click — AppNav debounces it (single click = toggle, five rapid
   * clicks = the secret access gate), exactly like the old header logo.
   */
  onLogoActivate: () => void;
  /** Immediate collapse handler for the explicit expanded-header collapse button. */
  onCollapse?: () => void;
  items: readonly NavItem[];
  trwVisible: boolean;
  currentPage: string;
  loading: boolean;
  user: {
    id: string;
    email?: string;
    user_metadata?: { full_name?: string; avatar_url?: string };
  } | null;
  authProfile: { avatarUrl?: string | null } | null;
  isAdmin: boolean;
  isAdminLoading: boolean;
  onNavigate: (page: string) => void;
  onSignOut: () => void;
  tNav: (key: string) => string;
  tMobileNav: (key: string) => string;
  /** Active faculty preset's display name (#277) — null/undefined on core. */
  facultyName?: string | null;
}

/**
 * Collapsible side navigation rail (desktop ≥lg) — replaces the top navbar.
 * Collapsed (default, ~64px): mark logo + page icons with tooltips.
 * Expanded (~240px): lockup logo (mark + MASARX) + labels + active pill.
 * RTL: `start-0` anchors the rail to the right in Arabic automatically.
 */
export function SideNav({
  isMounted,
  expanded,
  onLogoActivate,
  onCollapse,
  items,
  trwVisible,
  currentPage,
  loading,
  user,
  authProfile,
  isAdmin,
  isAdminLoading,
  onNavigate,
  onSignOut,
  tNav,
  tMobileNav,
  facultyName,
}: SideNavProps) {
  const zane = useZaneSidebar();
  const tAssistant = useTranslations("aiAssistant");
  const [zaneChatsOpen, setZaneChatsOpen] = useState(true);

  useEffect(() => {
    if (zane.isAssistantActive) {
      setZaneChatsOpen(true);
    }
  }, [zane.isAssistantActive]);

  const itemButtonClass = (active: boolean) =>
    `group flex shrink-0 items-center gap-3 rounded-xl text-sm font-bold transition-colors focus:outline-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b82f6] ${
      expanded ? "w-full px-3 py-2.5" : "h-11 w-11 justify-center"
    } ${
      active
        ? "bg-brand-blue/10 text-brand-blue dark:text-cyan-400"
        : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white"
    }`;

  return (
    <aside
      aria-label={tNav("primaryNavAria")}
      className={`hidden lg:flex fixed inset-y-0 start-0 z-header flex-col overflow-hidden border-e border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-950 transition-[width] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] ${
        expanded ? "w-60" : "w-16"
      }`}
    >
      {/* Collapsed: the mark logo is the expand toggle. Expanded: lockup +
          faculty chip + an explicit PanelLeftClose collapse button — the logo
          button stays the aria-expanded toggle in BOTH states and is
          addressed in e2e via data-testid="sidenav-logo-toggle" (the settings
          gear's own aria-expanded never collides with it). */}
      <div
        className={`flex shrink-0 border-b border-slate-200/60 dark:border-slate-800/60 ${
          expanded
            ? `flex-col justify-center gap-1 px-3 ${facultyName ? "min-h-16 py-2" : "h-16"}`
            : "h-16 items-center justify-center"
        }`}
      >
        {expanded ? (
          <>
            <div className="flex w-full min-w-0 items-center justify-between gap-2">
              <button
                type="button"
                onClick={onLogoActivate}
                data-testid="sidenav-logo-toggle"
                aria-expanded={true}
                aria-label={tMobileNav("brand")}
                className="flex h-11 items-center justify-center rounded-xl px-1 hover:bg-slate-100 dark:hover:bg-white/5 focus:outline-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b82f6]"
              >
                <DynamicLogo
                  width={116}
                  height={40}
                  className="object-contain h-9 w-auto"
                  priority
                />
              </button>
              {/* #277 — the faculty chip rides only in the expanded rail; the
                  collapsed 64px rail and core branding render exactly as
                  before. */}
            </div>
            {facultyName ? (
              <div className="flex min-w-0 self-start">
                <FacultyBadge facultyName={facultyName} />
              </div>
            ) : null}
            <button
              type="button"
              onClick={onCollapse ?? onLogoActivate}
              aria-label={tNav("collapseSidebar")}
              title={tNav("collapseSidebar")}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white focus:outline-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b82f6]"
            >
              <PanelLeftClose
                className="h-4 w-4 rtl:scale-x-[-1]"
                aria-hidden="true"
              />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onLogoActivate}
            data-testid="sidenav-logo-toggle"
            aria-expanded={false}
            aria-label={tNav("expandSidebar")}
            className="flex h-11 items-center justify-center rounded-xl px-1 hover:bg-slate-100 dark:hover:bg-white/5 focus:outline-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b82f6]"
          >
            <DynamicLogo
              variant="mark"
              width={32}
              height={32}
              className="object-contain w-8 h-8"
              priority
            />
          </button>
        )}
      </div>

      <nav
        aria-label={tNav("primaryNavAria")}
        className="flex flex-1 min-h-0 flex-col gap-1 overflow-y-auto overflow-x-hidden px-2 py-3 custom-scrollbar"
      >
        {items.map((item) => {
          const active = isMounted && item.isActive();
          const Icon = NAV_ICONS[item.key] ?? BookOpen;
          const isAssistantItem = item.key === "assistant";
          const showZaneStatusDot = isAssistantItem && zane.isAssistantActive;
          const showZaneAccordion =
            isAssistantItem && expanded && zane.isAssistantActive;

          const iconEl = (
            <span className="relative inline-flex shrink-0">
              <Icon className="w-5 h-5 shrink-0" aria-hidden />
              {showZaneStatusDot && (
                <span
                  data-testid="zane-sidenav-status-dot"
                  className={`absolute -top-0.5 -end-0.5 h-2 w-2 rounded-full ring-2 ring-white dark:ring-slate-950 ${
                    zane.status === "working"
                      ? "bg-cyan-400 animate-pulse"
                      : "bg-emerald-500"
                  }`}
                  aria-hidden="true"
                />
              )}
            </span>
          );

          if (showZaneAccordion) {
            return (
              <div key={item.key} className="flex flex-col">
                <div className="flex w-full items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onNavigate(item.page)}
                    aria-current={active ? "page" : undefined}
                    className={`group flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold transition-colors focus:outline-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b82f6] ${
                      active
                        ? "bg-brand-blue/10 text-brand-blue dark:text-cyan-400"
                        : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    {iconEl}
                    <span className="truncate">{item.label}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setZaneChatsOpen((prev) => !prev)}
                    aria-expanded={zaneChatsOpen}
                    aria-label={tAssistant("toggleZaneChats")}
                    title={tAssistant("toggleZaneChats")}
                    className="flex h-9 w-8 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white focus:outline-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b82f6]"
                  >
                    <ChevronDown
                      className={`h-4 w-4 transition-transform duration-200 ${
                        zaneChatsOpen ? "rotate-180" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </div>

                {zaneChatsOpen && (
                  <div className="mt-1 ms-3 border-s border-slate-200/80 ps-2.5 pe-0.5 py-1 dark:border-slate-800/80">
                    <ZaneNavSubmenu />
                  </div>
                )}
              </div>
            );
          }

          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onNavigate(item.page)}
              aria-current={active ? "page" : undefined}
              title={expanded ? undefined : item.label}
              aria-label={expanded ? undefined : item.label}
              className={itemButtonClass(active)}
            >
              {iconEl}
              {expanded && <span className="truncate">{item.label}</span>}
              {expanded && active && (
                <span
                  className="ms-auto h-1.5 w-1.5 shrink-0 rounded-full bg-brand-blue dark:bg-cyan-400"
                  aria-hidden
                />
              )}
            </button>
          );
        })}

        {trwVisible && (
          <button
            type="button"
            onClick={() => onNavigate("non-academic")}
            aria-current={
              isMounted && currentPage === "non-academic" ? "page" : undefined
            }
            title={expanded ? undefined : tMobileNav("theRealWorld")}
            aria-label={expanded ? undefined : tMobileNav("theRealWorld")}
            className={itemButtonClass(
              isMounted && currentPage === "non-academic",
            )}
          >
            <Globe className="w-5 h-5 shrink-0" aria-hidden />
            {expanded && (
              <span className="truncate">{tMobileNav("theRealWorld")}</span>
            )}
          </button>
        )}
      </nav>

      {/* Controls pinned to the bottom: theme, language, account. */}
      <div className="flex shrink-0 flex-col items-center gap-1 border-t border-slate-200/60 dark:border-slate-800/60 p-2">
        {/* One settings control: theme + language live in its popover
            (owner request 2026-11-29); the mobile drawer keeps its labeled
            rows, where a nested menu would read worse. */}
        <SettingsMenu />
        <UserMenu
          isMounted={isMounted}
          loading={loading}
          user={user}
          profile={authProfile}
          isAdmin={isAdmin}
          isAdminLoading={isAdminLoading}
          compact={!expanded}
          handleNavigate={onNavigate}
          handleSignOut={onSignOut}
          tNav={tNav}
        />
      </div>
    </aside>
  );
}
