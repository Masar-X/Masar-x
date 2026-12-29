"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useAuth } from "@/contexts/AuthContext";
import { useUserAcademic } from "@/hooks/useUserAcademic";
import { resolveTenantDisplayName } from "@/lib/tenant-display-name";

/**
 * Issue #527 — the first-run institutional opening screen.
 *
 * Three elements and nothing else: the institution's name, one paragraph on
 * what the platform is, and one call to action. All copy comes from the
 * `onboarding.opening` messages (including the fallback product name); the
 * institution name is interpolated into the headline via ICU so each locale
 * keeps its own word order.
 *
 * "First run" reuses the exact signal of `AcademicOnboardingGate`: an
 * authenticated non-admin student whose profile has no academic details yet
 * (and whose profile fetch did not fail). A returning student, an admin, or a
 * failed profile fetch never sees this overlay.
 *
 * Dismissal reuses this codebase's existing localStorage dismiss pattern
 * (`PWAInstallPrompt`, `DesktopAppBannerClient`, `NotificationProvider`), so
 * once the CTA is used the opening screen never appears again in that browser.
 */
export const OPENING_SEEN_STORAGE_KEY = "masarx_onboarding_opening_seen";

function hasSeenOpening(): boolean {
  try {
    return localStorage.getItem(OPENING_SEEN_STORAGE_KEY) === "1";
  } catch {
    // Storage blocked (private mode / hardened browser): show it once now,
    // the dismissal just cannot persist.
    return false;
  }
}

export function OnboardingOpeningScreen() {
  const t = useTranslations("onboarding.opening");
  const locale = useLocale();
  const { user, loading: authLoading, isAdmin } = useAuth();
  const { academic, loading: academicLoading, fetchFailed } = useUserAcademic();
  const [isVisible, setIsVisible] = useState(false);

  // First run = the same all-null academic profile check that
  // AcademicOnboardingGate uses before redirecting to /onboarding/academic.
  const isFirstRun =
    !!user &&
    !isAdmin &&
    !fetchFailed &&
    academic.department_id === null &&
    academic.level === null &&
    academic.semester === null;

  const userId = user?.id;

  useEffect(() => {
    if (!isFirstRun) {
      setIsVisible(false);
      return;
    }
    setIsVisible(!hasSeenOpening());
  }, [isFirstRun, userId]);

  const handleStart = () => {
    setIsVisible(false);
    try {
      localStorage.setItem(OPENING_SEEN_STORAGE_KEY, "1");
    } catch {
      // Nothing to do — see hasSeenOpening.
    }
  };

  if (authLoading || academicLoading) return null;
  if (!isVisible) return null;

  // Fixed overlay: covers the app chrome and the underlying page so the
  // first-run screen shows exactly three elements. Dismissing it reveals the
  // page beneath (the academic setup form the gate already redirects to).
  // Explicit dir keeps headline, body and CTA stacked in authored order for
  // RTL; no directional icons or Latin-only punctuation in the markup.
  const dir = locale === "ar" ? "rtl" : "ltr";

  return (
    <div
      dir={dir}
      data-testid="onboarding-opening"
      className="fixed inset-0 z-[150] flex items-center justify-center overflow-y-auto bg-slate-50 p-4 dark:bg-brand-navy"
    >
      <section className="modern-card w-full max-w-2xl p-8 text-center sm:p-12">
        <h1 className="text-2xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
          {t("headline", {
            name: resolveTenantDisplayName(locale) ?? t("fallbackName"),
          })}
        </h1>
        <p className="mt-4 text-base sm:text-lg font-medium text-slate-600 dark:text-slate-300">
          {t("body")}
        </p>
        <button
          type="button"
          onClick={handleStart}
          className="mt-8 inline-flex items-center justify-center rounded-2xl bg-brand-blue px-6 py-3.5 text-base font-bold text-white shadow-lg shadow-brand-blue/25 transition-all hover:bg-brand-sky"
        >
          {t("cta")}
        </button>
      </section>
    </div>
  );
}
