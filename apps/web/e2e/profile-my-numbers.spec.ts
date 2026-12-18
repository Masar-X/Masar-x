import { expect, test, type Page } from "@playwright/test";

import { seedAuthedSession } from "./helpers/auth";

/**
 * /profile "My numbers" (#500, spec 074) — the reachable route contracts in
 * both locales.
 *
 * spec 056 found the wall: the middleware (src/lib/supabase/proxy.ts, guard
 * 3 on /profile|/quiz-attempts|/add-video|/add-file) resolves the session
 * SERVER-side with supabase.auth.getUser() against the real Supabase
 * project, and a seeded mock cookie carries a rejected JWT. /profile
 * therefore redirects mock-authed visitors exactly like anonymous ones —
 * the authed render of the section is unreachable with route mocks until
 * the local Supabase stub server lands (spec 056 §1 follow-up). The
 * section's rendering + aggregation contract is covered by the vitest layer
 * (component + hook + shared helper tests); the quiz_attempts /
 * user_progress route mocks below document the data contract that stub
 * unlock will serve.
 */

const USER_ID = "00000000-0000-4000-8000-00000000e2e5";
const ERROR_BOUNDARY =
  /Application error|Something went wrong|حدث خطأ|حدث شيء ما|عذرًا/;
const LOGIN_URL = /\/(ar|en)\/login$/;

// Cold Turbopack compiles on a local dev server (protected-routes precedent).
test.setTimeout(120_000);

async function mockAnonAuth(page: Page) {
  // Catch-all FIRST (LIFO) — the page's incidental reads resolve [].
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/platform_settings*", (route) =>
    route.fulfill({ json: { key: "default_semester", value: "1" } }),
  );
  await page.route("**/auth/v1/user", (route) =>
    route.fulfill({ json: { id: null, email: null, aud: null } }),
  );
  await page.route("**/auth/v1/token*", (route) =>
    route.fulfill({ json: { error: "no_session" } }),
  );
}

async function mockSeededProfile(page: Page) {
  // Catch-all FIRST (LIFO); the two #500 table mocks below are the data
  // contract the future stub unlock serves.
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/platform_settings*", (route) =>
    route.fulfill({ json: { key: "default_semester", value: "1" } }),
  );
  await page.route("**/rest/v1/quiz_attempts*", (route) =>
    route.fulfill({
      json: [
        {
          id: "00000000-0000-4000-8000-00000000a501",
          quiz_id: "00000000-0000-4000-8000-00000000q501",
          user_id: USER_ID,
          score: 8,
          total_questions: 10,
          finished_at: "2026-12-15T10:00:00Z",
          created_at: "2026-12-15T09:00:00Z",
          quizzes: { subject: "Sample subject" },
        },
      ],
    }),
  );
  await page.route("**/rest/v1/user_progress*", (route) =>
    route.fulfill({
      json: [{ content_id: "content-1", completed_at: "2026-12-14T10:00:00Z" }],
    }),
  );
}

test.describe("profile my-numbers routes (#500, spec 074)", () => {
  test("anonymous visitors are redirected to login in both locales", async ({
    page,
  }) => {
    await mockAnonAuth(page);
    for (const locale of ["ar", "en"]) {
      await page.goto(`/${locale}/profile`, { waitUntil: "domcontentloaded" });
      await page.waitForURL(LOGIN_URL, { timeout: 30_000 });
      await expect(page.locator("body")).not.toContainText(ERROR_BOUNDARY);
    }
  });

  test("the seeded mock session is bounced by the SSR wall in both locales (spec 056)", async ({
    page,
    baseURL,
  }) => {
    await mockSeededProfile(page);
    await seedAuthedSession(page, { baseURL, userId: USER_ID });
    for (const locale of ["ar", "en"]) {
      await page.goto(`/${locale}/profile`, { waitUntil: "domcontentloaded" });
      await page.waitForURL((url) => !url.pathname.includes("/profile"), {
        timeout: 30_000,
      });
      await expect(page.locator("body")).not.toContainText(ERROR_BOUNDARY);
    }
  });
});
