import { useState, useEffect } from "react";
import { Download, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { isMobileUserAgent } from "@/lib/github-releases";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: ReadonlyArray<string>;
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

interface PWAInstallPromptProps {
  /**
   * Reports whether the install card is on screen (issue #503). The stack uses
   * it to hold the notifications card back while this one owns the slot.
   */
  onVisibilityChange?: (visible: boolean) => void;
}

export function PWAInstallPrompt({
  onVisibilityChange,
}: PWAInstallPromptProps = {}) {
  const t = useTranslations("pwa");
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      // Issue #569: the install card is the mobile affordance. On desktop the
      // Windows download strip (DesktopAppBanner) is the only install action,
      // so the card never shows there — and the event is still swallowed so
      // no native install banner competes with the strip.
      if (!isMobileUserAgent(navigator.userAgent)) {
        e.preventDefault();
        return;
      }
      // Don't show on reset-password page or if dismissed
      if (
        window.location.pathname.includes("reset-password") ||
        localStorage.getItem("pwa-install-dismissed") === "true"
      ) {
        return;
      }
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setShowPrompt(true);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setShowPrompt(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    // Check if app is already installed
    if (
      "standalone" in window.navigator &&
      (window.navigator as Navigator & { standalone?: boolean }).standalone ===
        true
    ) {
      setShowPrompt(false);
    }

    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt,
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;

    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;

    if (outcome === "accepted") {
      // User accepted the install prompt
    } else {
      // User dismissed the install prompt
    }

    setDeferredPrompt(null);
    setShowPrompt(false);
  };

  const handleDismiss = () => {
    setShowPrompt(false);
    // Store dismissal in localStorage to not show again
    localStorage.setItem("pwa-install-dismissed", "true");
  };

  // `showPrompt` short-circuits before localStorage is read, so the server
  // render never touches it.
  const visible =
    showPrompt && localStorage.getItem("pwa-install-dismissed") !== "true";

  useEffect(() => {
    onVisibilityChange?.(visible);
  }, [visible, onVisibilityChange]);

  // Don't show if user already dismissed or if prompt not available
  if (!visible) {
    return null;
  }

  return (
    // Positioning lives in BottomBannerStack (issue #447): the install card is
    // the stack's bottom item and must not place itself.
    <div className="w-full">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 p-3 sm:p-4">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-blue-100 dark:bg-blue-900 p-2 rounded-full">
              <Download className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                {t("title")}
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                {t("description")}
              </p>
            </div>
          </div>
          <button
            onClick={handleDismiss}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="mt-3 flex gap-2">
          <button
            onClick={handleInstallClick}
            className="flex-1 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium py-2 px-4 rounded-md transition-colors"
          >
            {t("install")}
          </button>
          <button
            onClick={handleDismiss}
            className="shrink-0 rounded-md border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
          >
            {t("later")}
          </button>
        </div>
      </div>
    </div>
  );
}
