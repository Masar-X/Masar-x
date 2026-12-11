"use client";

import { PWAInstallPrompt } from "./PWAInstallPrompt";
import { NotificationPrompt } from "./NotificationManager";

/**
 * One bottom-anchored stack for the web-only banners (issue #447).
 *
 * `PWAInstallPrompt` and `NotificationPrompt` used to position themselves
 * independently (`fixed bottom-4 ... z-50` for the install card, `fixed
 * bottom-20 ... z-40` for the notifications card, same right anchor), so the
 * taller install card painted over the lower half of the notifications card,
 * its buttons included, for the whole session whenever both were visible.
 * The 20s deferral in `NotificationProvider` never prevented that: the
 * install card persists until it is dismissed or installed.
 *
 * Positioning now lives here, once, and the banners are normal-flow children
 * of a column stack, so they cannot overlap whatever their height is in `ar`
 * or `en`.
 *
 * Precedence: the notifications-permission banner renders first (upper slot)
 * and the install banner last (bottom anchor). The notifications prompt only
 * appears ~20s after load, so putting it above the install card means the
 * install card never moves when it shows up. Both banners stay mounted and
 * visible, so neither message is swallowed.
 *
 * z-50 is the install card's previous level and the higher of the two;
 * surfaces that must paint above this stack have to exceed it (the desktop
 * UpdateToast uses z-[10000]). Add future bottom banners here rather than as
 * new fixed siblings in `Layout`.
 */
export function BottomBannerStack() {
  return (
    <div
      data-testid="bottom-banner-stack"
      className="fixed bottom-4 left-3 right-3 sm:left-4 sm:right-4 z-50 flex flex-col gap-2 md:left-auto md:right-4 md:w-96 lg:rtl:ms-[var(--sidenav-w,4rem)]"
    >
      {/* rtl+lg: clear the right-anchored sidenav rail (var set by AppNav; 4rem = collapsed fallback) */}
      <NotificationPrompt />
      <PWAInstallPrompt />
    </div>
  );
}
