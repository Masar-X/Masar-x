"use client";

import { useEffect, useRef, useState } from "react";
import { BOTTOM_BANNER_STACK_HEIGHT_VAR } from "@/lib/bannerStackHeight";
import { PWAInstallPrompt } from "./PWAInstallPrompt";
import { NotificationPrompt } from "./NotificationManager";

/**
 * One bottom-anchored stack for the web-only banners (issues #447, #503).
 *
 * `PWAInstallPrompt` and `NotificationPrompt` used to position themselves
 * independently (`fixed bottom-4 ... z-50` for the install card, `fixed
 * bottom-20 ... z-40` for the notifications card, same right anchor), so the
 * taller install card painted over the lower half of the notifications card,
 * its buttons included, for the whole session whenever both were visible.
 * Positioning now lives here, once, and the banners are normal-flow children
 * of a column stack, so they cannot overlap each other whatever their height
 * is in `ar` or `en`.
 *
 * Issue #503: the stack itself sat on top of the chat composer, so a
 * first-time visitor on the assistant page could not click Send until both
 * cards were dismissed. Two things fix that:
 *
 * 1. One banner at a time. The install card owns the slot; the
 *    notifications-permission card renders only once the install card is
 *    resolved (dismissed or installed), or immediately when no install
 *    prompt is available. They no longer queue up in the same corner.
 * 2. The stack publishes its height as `--bottom-banner-stack-height` on the
 *    document element, and bottom-pinned content reserves that space (the
 *    composer in `ai/ChatInput`). The variable is removed on unmount, so
 *    pages without the stack are untouched.
 *
 * z-50 is the install card's previous level and the higher of the two;
 * surfaces that must paint above this stack have to exceed it (the desktop
 * UpdateToast uses z-[10000]). Add future bottom banners here rather than as
 * new fixed siblings in `Layout`.
 */
export function BottomBannerStack() {
  const stackRef = useRef<HTMLDivElement>(null);
  const [installShowing, setInstallShowing] = useState(false);

  useEffect(() => {
    const el = stackRef.current;
    if (!el) return;

    const root = document.documentElement;
    const publish = (height: number) => {
      root.style.setProperty(
        BOTTOM_BANNER_STACK_HEIGHT_VAR,
        `${Math.ceil(height)}px`,
      );
    };

    // First paint: an empty stack measures 0, which collapses the composer
    // padding back to its own value.
    publish(el.getBoundingClientRect().height);

    if (typeof ResizeObserver === "undefined") {
      return () => root.style.removeProperty(BOTTOM_BANNER_STACK_HEIGHT_VAR);
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      publish(entry ? entry.contentRect.height : el.getBoundingClientRect().height);
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      root.style.removeProperty(BOTTOM_BANNER_STACK_HEIGHT_VAR);
    };
  }, []);

  return (
    <div
      ref={stackRef}
      data-testid="bottom-banner-stack"
      className="fixed bottom-4 left-3 right-3 sm:left-4 sm:right-4 z-50 flex flex-col gap-2 md:left-auto md:right-4 md:w-96 lg:rtl:ms-[var(--sidenav-w,4rem)]"
    >
      {/* rtl+lg: clear the right-anchored sidenav rail (var set by AppNav; 4rem = collapsed fallback) */}
      <PWAInstallPrompt onVisibilityChange={setInstallShowing} />
      {!installShowing && <NotificationPrompt />}
    </div>
  );
}
