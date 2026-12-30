import { expect, test } from "@playwright/test";

import { seedAuthedSession } from "./helpers/auth";

/**
 * #558 / #559 / #560 / #561 — the "Add a subject for this term" dialog and the
 * subjects page heading.
 *
 * The dialog used to render inside the panel's card, so that ancestor's
 * containing block and stacking context trapped the fixed overlay: the actions
 * were clipped, the subject cards painted over them, and a second pale surface
 * showed around the dialog's edges. The results area also carried the search
 * field's border and radius, so every message state read as a second input.
 *
 * These assertions are geometry and stacking facts rather than screenshots, so
 * they hold at any viewport the suite runs at.
 */

const USER_ID = "00000000-0000-4000-8000-00000000e2e12";
const DEPARTMENT_ID = "00000000-0000-4000-8000-00000000d3p7";

const SUBJECTS = Array.from({ length: 14 }, (_, i) => ({
  id: `00000000-0000-4000-8000-0000000000${String(i + 10).padStart(2, "0")}`,
  name: `مادة ${i + 1}`,
  name_en: `Subject ${i + 1}`,
  is_academic: true,
  semester: 1,
  level: 1,
  show_on_home: true,
  created_at: "2025-01-01T00:00:00Z",
  status: "approved",
}));

for (const locale of ["en", "ar"]) {
  test.describe(`subjects dialog (${locale}, short viewport)`, () => {
    test.use({ viewport: { width: 1280, height: 600 } });

    test("the dialog is a real modal and its message states are plain text", async ({
      page,
      baseURL,
    }) => {
      await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
      await page.route("**/rest/v1/platform_settings*", (route) =>
        route.fulfill({ json: { key: "default_semester", value: "1" } }),
      );
      await page.route("**/rest/v1/profiles*", (route) =>
        route.fulfill({
          json: { id: USER_ID, level: 1, semester: 1, department_id: DEPARTMENT_ID },
        }),
      );
      await page.route("**/rest/v1/subjects*", (route) => route.fulfill({ json: SUBJECTS }));
      // Only three of the fourteen are already in the student's list, so the
      // picker has results to render.
      await page.route("**/rest/v1/rpc/student_effective_subjects*", (route) =>
        route.fulfill({
          json: SUBJECTS.slice(0, 3).map((s) => ({
            subject_id: s.id,
            name: s.name,
            name_en: s.name_en,
            show_on_home: true,
            source: "cohort",
            tag: null,
          })),
        }),
      );
      await seedAuthedSession(page, { baseURL, userId: USER_ID });

      await page.goto(`/${locale}/subjects`, { waitUntil: "domcontentloaded" });
      const addButton = page
        .getByRole("button", { name: /إضافة مادة|Add a subject/ })
        .first();
      await expect(addButton).toBeVisible({ timeout: 15_000 });

      // #561: the heading clears the fixed header at this height.
      const heading = page.getByRole("heading", { level: 1 });
      await expect(heading).toBeVisible();
      const headingTop = (await heading.boundingBox())?.y ?? 0;
      expect(headingTop).toBeGreaterThan(0);

      await addButton.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expect(page.getByRole("option").first()).toBeVisible();

      // #558: the dialog is anchored to the viewport, and its action row is
      // inside it and topmost — no subject card paints over the buttons.
      const modal = await page.evaluate(() => {
        const dialogEl = document.querySelector("[role=dialog]") as HTMLElement | null;
        const buttons = Array.from(dialogEl?.querySelectorAll("button") ?? []);
        const submit = buttons.find((b) =>
          /Add subject|إضافة المادة/.test((b.textContent ?? "").trim()),
        ) as HTMLElement | undefined;
        const rect = submit?.getBoundingClientRect();
        const top = rect
          ? document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
          : null;
        const dialogRect = dialogEl?.getBoundingClientRect();
        return {
          submitInViewport: rect
            ? rect.top >= 0 && rect.bottom <= window.innerHeight
            : false,
          submitIsTopmost: Boolean(
            submit && top && (top === submit || submit.contains(top)),
          ),
          dialogInViewport: dialogRect
            ? dialogRect.top >= 0 && dialogRect.bottom <= window.innerHeight
            : false,
          htmlLocked: document.documentElement.style.overflow === "hidden",
        };
      });
      expect(modal.dialogInViewport).toBe(true);
      expect(modal.submitInViewport).toBe(true);
      expect(modal.submitIsTopmost).toBe(true);
      expect(modal.htmlLocked).toBe(true);

      // The list fades at the scroll edges instead of slicing a row against
      // the section below it.
      const mask = await page.evaluate(() => {
        const list = document.querySelector("[role=listbox]");
        const scroller = list?.parentElement as HTMLElement | null;
        return scroller ? window.getComputedStyle(scroller).maskImage : "none";
      });
      expect(mask).not.toBe("none");

      // #560: the no-match message is plain text, not an input-shaped box.
      await page.getByRole("searchbox").fill("zzzzz");
      const noResults = page.getByText(/No subject matches that search|لا توجد مادة/);
      await expect(noResults).toBeVisible();
      const box = await noResults.evaluate((el) => {
        const styles = window.getComputedStyle(el.parentElement as HTMLElement);
        return {
          borderTop: styles.borderTopWidth,
          borderRadius: styles.borderTopLeftRadius,
        };
      });
      expect(box.borderTop).toBe("0px");
      expect(box.borderRadius).toBe("0px");
    });
  });
}
