import { test, expect } from "@playwright/test";

// Context7 Ask (spec 069): hidden, server-rendered, no visible change.
const ENDPOINT = "https://context7.com/api/v2/ask?siteKey=ask_bd484eaad3248717356cacd7";

test.describe("Context7 Ask (spec 069)", () => {
  test("verification meta in server-rendered <head>, no visible additions", async ({ page }) => {
    const res = await page.goto("/ar");
    expect(res, "page response").toBeTruthy();

    // server-rendered HTML already contains both, before any JS
    const html = (await res!.text()) ?? "";
    expect(html).toContain('<meta name="context7-site-verification" content="ask_bd484eaad3248717356cacd7"');
    expect(html).toContain("data-context7-ask=\"true\"");
    expect(html).toContain("This site has a search endpoint");

    // meta in head
    await expect(page.locator('head meta[name="context7-site-verification"]')).toHaveAttribute(
      "content",
      "ask_bd484eaad3248717356cacd7",
    );

    // hidden note: first in body, sr-only + aria-hidden, exact content
    const note = page.locator("body > blockquote[data-context7-ask=\"true\"]").first();
    await expect(note).toHaveAttribute("aria-hidden", "true");
    await expect(note).toHaveClass(/sr-only/);
    // not visible to people: `.sr-only` 1px clipped + aria-hidden (Playwright
    // counts a 1px box as "visible", so assert the sr-only contract directly)
    await expect(note.locator("h2")).toHaveText("Search");
    await expect(note).toContainText("Page index:");
    await expect(note).toContainText(`${ENDPOINT}&query=`);
    await expect(note).toContainText("It returns documentation that answers the question");

    // `.sr-only` computed styles (1px, clipped, absolute, no border)
    const styles = await note.evaluate((el) => {
      const s = getComputedStyle(el);
      return { position: s.position, width: s.width, height: s.height, overflow: s.overflow, border: s.border };
    });
    expect(styles.position).toBe("absolute");
    expect(styles.width).toBe("1px");
    expect(styles.height).toBe("1px");
    expect(styles.overflow).toBe("hidden");

    // nothing visible was added
    const box = await note.boundingBox();
    expect(box!.width).toBeLessThanOrEqual(1);
    expect(box!.height).toBeLessThanOrEqual(1);

    // `Link … rel="search"` appended next to existing links
    const link = res!.headers()["link"] ?? "";
    expect(link).toContain(`<${ENDPOINT}>`);
    expect(link).toContain('rel="search"');
    expect(link).toContain('type="text/plain"');
    expect(link).toContain('title="Search masarx.vercel.app"');
    expect(link).toContain('rel="alternate"'); // existing preserved
  });

  test("/llms.txt has `## Search` built from the shared endpoint", async ({ request }) => {
    const res = await request.get("/llms.txt");
    expect(res.ok()).toBeTruthy();
    const body = await res.text();
    expect(body.startsWith("# Masar X")).toBe(true);
    expect(body.indexOf("## Search")).toBeLessThan(body.indexOf("Key notes"));
    expect(body).toContain(`${ENDPOINT}&query=<URL-encoded question>`);
  });
});
