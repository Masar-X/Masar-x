import { expect, test, type Page } from "@playwright/test";

/**
 * Issue #503: the install and notifications banners sat in a fixed
 * bottom-right slot that covered the ZANE composer, so a first-time visitor
 * could not click Send until both cards were dismissed.
 *
 * The spec drives the real page, fires the Chromium install event the banner
 * listens for, and then asks the document what is actually painted on top of
 * the Send button's centre. Before the fix that point resolved to the banner
 * card; after it resolves to the button itself, and the composer has moved up
 * out of the stack's rectangle.
 *
 * Text is never asserted: the assertions are geometry plus the hit test, so
 * the same spec runs unchanged in both locales.
 */

const STACK = '[data-testid="bottom-banner-stack"]';
const SEND = '[data-testid="chat-send-button"]';

// Issue #569: the install card is now the phone-only affordance (desktop shows
// the Windows download strip instead), so these install-card geometry tests
// run with a phone UA. Viewport stays desktop so the composer layout is the
// same one #503 originally measured.
test.use({
  userAgent:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
});

/** Fire the event Chromium emits on a PWA-eligible page. */
async function fireInstallPrompt(page: Page) {
  await page.evaluate(() => {
    window.dispatchEvent(new Event("beforeinstallprompt", { cancelable: true }));
  });
}

async function stackHeight(page: Page) {
  return (await page.locator(STACK).boundingBox())?.height ?? 0;
}

async function sendButtonHit(page: Page) {
  const box = await page.locator(SEND).boundingBox();
  if (!box) throw new Error("Send button has no bounding box");
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

  return page.evaluate(({ x, y }) => {
    const hit = document.elementFromPoint(x, y);
    const button = document.querySelector(
      '[data-testid="chat-send-button"]',
    );
    return {
      hitTestId:
        hit?.closest("[data-testid]")?.getAttribute("data-testid") ?? null,
      onButton: Boolean(button && hit && (hit === button || button.contains(hit))),
    };
  }, point);
}

for (const locale of ["en", "ar"] as const) {
  test(`the install banner leaves the composer's Send button clickable (${locale})`, async ({
    page,
  }) => {
    await page.goto(`/${locale}/ai-assistant`);
    await expect(page.locator(SEND)).toBeVisible();

    // Nothing pinned to the bottom yet: the stack is empty and takes no room.
    expect(await stackHeight(page)).toBe(0);

    await fireInstallPrompt(page);
    await expect
      .poll(() => stackHeight(page), { message: "install banner should appear" })
      .toBeGreaterThan(0);

    const { onButton, hitTestId } = await sendButtonHit(page);
    expect(
      hitTestId,
      `the Send button's centre is covered by ${hitTestId}`,
    ).toBe("chat-send-button");
    expect(onButton).toBe(true);

    // The composer also clears the stack's rectangle, not just the hit point.
    const send = await page.locator(SEND).boundingBox();
    const stack = await page.locator(STACK).boundingBox();
    expect(send && stack).toBeTruthy();
    if (send && stack) {
      const overlaps =
        send.x < stack.x + stack.width &&
        stack.x < send.x + send.width &&
        send.y < stack.y + stack.height &&
        stack.y < send.y + send.height;
      expect(overlaps, "composer must not sit under the banner stack").toBe(
        false,
      );
    }
  });
}

test("dismissing the banner gives the composer its space back", async ({
  page,
}) => {
  await page.goto("/en/ai-assistant");
  // The listener is attached on hydration; wait for the composer first.
  await expect(page.locator(SEND)).toBeVisible();
  await fireInstallPrompt(page);
  await expect.poll(() => stackHeight(page)).toBeGreaterThan(0);

  const paddedWhileShowing = await page
    .locator(SEND)
    .evaluate((el) => getComputedStyle(el.closest("div.shrink-0")!).paddingBottom);

  // The first button in the install card is its close control.
  await page.locator(`${STACK} button`).first().click();

  await expect.poll(() => stackHeight(page)).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem("pwa-install-dismissed"))).toBe(
    "true",
  );

  const paddedAfter = await page
    .locator(SEND)
    .evaluate((el) => getComputedStyle(el.closest("div.shrink-0")!).paddingBottom);
  expect(paddedWhileShowing).not.toBe(paddedAfter);
});
