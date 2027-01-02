// Issue #569: the Windows download strip and the PWA install card must be
// mutually exclusive — desktop sees the strip only, phones see the card only.
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/navigation", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

import { DesktopAppBannerClient } from "../DesktopAppBannerClient";
import type { Platform, ReleaseUrls } from "@/lib/github-releases";

const WINDOWS_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";

const RELEASE: ReleaseUrls = {
  version: "0.7.0",
  windowsInstaller: "https://github.com/Masar-X/Masar-x/releases/latest/download/Masar-X-Setup-0.7.0-x64.exe",
  windowsPortable: "https://github.com/Masar-X/Masar-x/releases/latest/download/Masar-X-Portable-0.7.0-x64.exe",
  installerSizeBytes: 120_000_000,
  portableSizeBytes: 140_000_000,
  releasesPage: "https://github.com/Masar-X/Masar-x/releases/latest",
};

const TRANSLATIONS = {
  title: "downloads.hero.title",
  subtitle: "downloads.hero.subtitle",
  primaryCta: "downloads.hero.primaryCta",
  secondaryCta: "downloads.hero.secondaryCta",
  allPlatformsCta: "downloads.hero.allPlatformsCta",
  dismiss: "downloads.hero.dismiss",
};

function renderBanner(initialPlatform: Platform = "windows") {
  return render(
    <DesktopAppBannerClient
      release={RELEASE}
      initialPlatform={initialPlatform}
      locale="en"
      translations={TRANSLATIONS}
    />,
  );
}

function stubUserAgent(ua: string) {
  return vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(ua);
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("DesktopAppBannerClient — install-affordance gating (issue #569)", () => {
  it("renders the Windows download strip on desktop", () => {
    stubUserAgent(WINDOWS_UA);
    renderBanner("windows");

    expect(screen.getByText("downloads.hero.title")).toBeDefined();
    expect(screen.getByText("v0.7.0")).toBeDefined();
    expect(screen.getByRole("link", { name: "downloads.hero.primaryCta" })).toHaveAttribute(
      "href",
      RELEASE.windowsInstaller,
    );
  });

  it("suppresses the Windows download strip on phones so only the PWA card shows", async () => {
    stubUserAgent(ANDROID_UA);
    renderBanner("android");

    await waitFor(() => {
      expect(screen.queryByText("downloads.hero.title")).toBeNull();
    });
  });
});
