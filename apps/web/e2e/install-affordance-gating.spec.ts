import { expect, test } from "@playwright/test";

/**
 * Issue #569: on desktop only the Windows download strip shows; on phones only
 * the PWA install card shows. Both affordances are exercised on the home page
 * with the real Chromium `beforeinstallprompt` event.
 */
const WINDOWS_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";

const STRIP_CTA = "Download for Windows";
const PWA_CARD_TITLE = "Install Masar-X on your phone";

async function fireInstallPrompt(page: import("@playwright/test").Page) {
  await page.evaluate(() => {
    window.dispatchEvent(new Event("beforeinstallprompt", { cancelable: true }));
  });
}

test.describe("desktop", () => {
  test.use({ userAgent: WINDOWS_UA });

  test("shows the Windows download strip and no PWA install card", async ({
    page,
  }) => {
    await page.goto("/en");
    await expect(page.getByRole("link", { name: STRIP_CTA })).toBeVisible();
    await fireInstallPrompt(page);
    await expect(page.getByText(PWA_CARD_TITLE)).toHaveCount(0);
  });
});

test.describe("mobile", () => {
  test.use({ userAgent: ANDROID_UA });

  test("shows the PWA install card and no Windows download strip", async ({
    page,
  }) => {
    await page.goto("/en");
    await expect(page.getByRole("link", { name: STRIP_CTA })).toHaveCount(0);
    // The listener attaches on hydration, so keep firing until the card shows.
    await expect
      .poll(async () => {
        await fireInstallPrompt(page);
        return page.getByText(PWA_CARD_TITLE).count();
      })
      .toBeGreaterThan(0);
    await expect(page.getByText(PWA_CARD_TITLE)).toBeVisible();
  });
});
