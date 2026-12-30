import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { seedAuthedSession } from "./helpers/auth";

/**
 * Issue #527 — first-run institutional opening screen.
 *
 * A first-run student (authenticated, all-null academic profile) gets one
 * overlay with exactly three elements: the tenant-named headline (falling
 * back to Masar-X when NEXT_PUBLIC_FACULTY is unset, as in CI), one body
 * paragraph, and the exact CTA. Dismissal persists in localStorage, so the
 * screen never returns; the CTA reveals the academic setup form that
 * AcademicOnboardingGate already redirects to. A returning student never sees
 * the overlay at all.
 */
test.setTimeout(120_000);

const USER_ID = "00000000-0000-4000-8000-00000000e527";

async function mockProfile(page: Page, returning: boolean) {
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/platform_settings*", (route) =>
    route.fulfill({ json: { key: "default_semester", value: "1" } }),
  );
  await page.route("**/rest/v1/profiles*", (route) => {
    if (route.request().method() === "POST") {
      return route.fulfill({ status: 201, json: null });
    }
    return route.fulfill({
      json: returning
        ? { id: USER_ID, level: 2, semester: 1, department_id: null }
        : { id: USER_ID, level: null, semester: null, department_id: null },
    });
  });
}

// Mirrors the tenant preset loader: CI builds with no NEXT_PUBLIC_FACULTY
// (fallback Masar-X), tenant deployments build with a preset.
const facultyId = process.env.NEXT_PUBLIC_FACULTY ?? "";
function facultyDisplayName(locale: "ar" | "en"): string {
  const file = new URL(
    `../../../packages/shared/src/messages/${locale}/faculty.json`,
    import.meta.url,
  );
  const table = JSON.parse(readFileSync(file, "utf8")) as Record<
    string,
    { displayName?: string }
  >;
  return table[facultyId]?.displayName ?? "Masar-X";
}
const tenantAr = facultyDisplayName("ar");
const tenantEn = facultyDisplayName("en");

const LOCALES = [
  {
    locale: "ar",
    dir: "rtl",
    headline: `أهلاً بك في ${tenantAr}`,
    cta: "ابدأ إعداد مسارك",
    academicTitle: "تحديد المستوى والترم",
  },
  {
    locale: "en",
    dir: "ltr",
    headline: `Welcome to ${tenantEn}`,
    cta: "Set Up My Workspace",
    academicTitle: "Select your level and semester",
  },
] as const;

for (const { locale, dir, headline, cta, academicTitle } of LOCALES) {
  test.describe(`opening screen (${locale})`, () => {
    for (const viewport of [
      { width: 1280, height: 900, label: "desktop" },
      { width: 390, height: 844, label: "mobile" },
    ]) {
      test(`${viewport.label} ${viewport.width}x${viewport.height}: three elements in order, CTA dismisses forever`, async ({
        page,
        baseURL,
      }) => {
        await page.setViewportSize({
          width: viewport.width,
          height: viewport.height,
        });
        await mockProfile(page, false);
        await seedAuthedSession(page, { baseURL, userId: USER_ID });

        await page.goto(`/${locale}/onboarding/academic`, {
          waitUntil: "domcontentloaded",
        });

        const overlay = page.getByTestId("onboarding-opening");
        const heading = page.getByRole("heading", { level: 1, name: headline });
        const body = overlay.locator("p");
        const button = page.getByRole("button", { name: cta, exact: true });

        await expect(heading).toBeVisible({ timeout: 30_000 });
        await expect(overlay).toHaveAttribute("dir", dir);
        await expect(body).toHaveCount(1);
        await expect(button).toHaveCount(1);
        await expect(overlay.locator("section > *")).toHaveCount(3);

        // Vertical order: headline, then body, then CTA (both RTL and LTR).
        const [hBox, pBox, bBox] = await Promise.all([
          heading.boundingBox(),
          body.boundingBox(),
          button.boundingBox(),
        ]);
        expect(hBox!.y).toBeLessThan(pBox!.y);
        expect(pBox!.y).toBeLessThan(bBox!.y);

        // Everything fits the viewport at both tested sizes.
        expect(bBox!.y + bBox!.height).toBeLessThanOrEqual(viewport.height);

        const shotsDir = process.env.OPENING_SHOTS_DIR;
        if (shotsDir) {
          await page.screenshot({
            path: `${shotsDir}/opening-${locale}-${viewport.label}.png`,
            fullPage: false,
          });
        }

        await button.click();
        await expect(overlay).toHaveCount(0);
        await expect(
          page.getByRole("heading", { level: 1, name: academicTitle }),
        ).toBeVisible();

        await page.reload({ waitUntil: "domcontentloaded" });
        await expect(
          page.getByRole("button", { name: cta, exact: true }),
        ).toHaveCount(0);
      });
    }

    test("returning student never sees the opening screen", async ({
      page,
      baseURL,
    }) => {
      await mockProfile(page, true);
      await seedAuthedSession(page, { baseURL, userId: USER_ID });

      await page.goto(`/${locale}/onboarding/academic`, {
        waitUntil: "domcontentloaded",
      });
      await expect(
        page.getByRole("button", { name: cta, exact: true }),
      ).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`/${locale}/?$`));
    });
  });
}
