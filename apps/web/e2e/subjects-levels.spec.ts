import { expect, test } from "@playwright/test";

/**
 * Subjects profile scoping — owner decision 2026-11-05 (supersedes the
 * spec 034 level tabs): level selection lives in the profile, so /subjects
 * renders no tab bar.
 *
 * Board decision 2026-12-30 ("guests see every published subject"): a guest
 * has no student level, so the catalog is not narrowed by level for guests.
 * Level filtering starts only once a student level is known. The page issues
 * one all-levels catalog read, which for an anonymous visitor keeps only the
 * show_on_home filter — there is no second level-scoped read behind it (#574
 * removed the grid's duplicate read).
 *
 * Unmocked real-data variant (T-016): the guest request is OBSERVED, not
 * intercepted (page.on("request") — the real call goes through to the live
 * Supabase project). The real seed data renders at least one subject card.
 * The signed-in variant (profile level N → level.eq.N) is covered by the
 * useSubjects unit tests — authed Playwright runs need the seeded-cookie
 * contract, which the server rejects (spec 056).
 */

test.describe("subjects profile scoping (no level tabs)", () => {
  test("anonymous visitor: no tab bar, one show_on_home catalog query with no level filter", async ({
    page,
  }) => {
    const subjectsUrls: string[] = [];
    page.on("request", (request) => {
      const url = decodeURIComponent(request.url());
      if (/\/rest\/v1\/subjects(\?|$)/.test(url)) {
        subjectsUrls.push(url);
      }
    });

    await page.goto("/ar/subjects", { waitUntil: "domcontentloaded" });

    // The spec 034 tab bar is gone — level comes from the profile only.
    await expect(page.getByTestId("subjects-level-tabs")).toHaveCount(0);
    await expect(page.getByTestId("subjects-level-tab")).toHaveCount(0);

    // Board decision 2026-12-30: guests see every published subject. The page
    // sends exactly one catalog query, filtered by show_on_home for anonymous
    // visitors and not narrowed to level 1.
    await expect.poll(() => subjectsUrls.length).toBe(1);
    expect(subjectsUrls[0]).toContain("show_on_home=eq.true");
    expect(subjectsUrls[0]).not.toContain("level.eq");
    expect(subjectsUrls[0]).not.toContain("semester.eq");

    // Real seed data renders at least one published subject card.
    await expect(page.locator('main [data-testid="subject-card"]').first()).toBeVisible({
      timeout: 20_000,
    });
  });
});
