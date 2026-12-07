import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// Root server layout (spec 069): Context7 meta + hidden note, server-rendered,
// no client JS. Mock Next's request APIs + next-intl + next/font.
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => ({ get: () => null })),
  cookies: vi.fn(async () => ({ get: () => undefined })),
}));
vi.mock("next-intl/server", () => ({
  getLocale: vi.fn(async () => "ar"),
  getTranslations: vi.fn(async () => (key: string) => key),
}));
vi.mock("@/lib/fonts/almaraiFont", () => ({ almaraiClassName: "almarai" }));
vi.mock("@/lib/fonts/interFont", () => ({ interClassName: "inter" }));

import RootLayout from "../layout";

const ENDPOINT = "https://context7.com/api/v2/ask?siteKey=ask_bd484eaad3248717356cacd7";

async function renderLayout(): Promise<string> {
  return renderToStaticMarkup(await RootLayout({ children: <div id="child">x</div> }));
}

describe("Context7 Ask in shared root layout (spec 069)", () => {
  it("renders the verification <meta> in server-rendered <head>", async () => {
    const html = await renderLayout();
    expect(html).toContain(
      '<meta name="context7-site-verification" content="ask_bd484eaad3248717356cacd7"',
    );
    // inside <head>, before ThemeScript script
    const headIdx = html.indexOf("<head");
    const metaIdx = html.indexOf("context7-site-verification");
    const bodyIdx = html.indexOf("<body");
    expect(headIdx).toBeGreaterThanOrEqual(0);
    expect(metaIdx).toBeGreaterThan(headIdx);
    expect(metaIdx).toBeLessThan(bodyIdx);
  });

  it("renders the hidden note at the top of <body>, server-side", async () => {
    const html = await renderLayout();
    const bodyStart = html.indexOf("<body");
    const noteIdx = html.indexOf("data-context7-ask");
    const childIdx = html.indexOf('id="child"');

    expect(noteIdx).toBeGreaterThan(bodyStart);
    expect(noteIdx).toBeLessThan(childIdx); // before {children}

    const note = html.slice(noteIdx, childIdx);
    expect(note).toContain("data-context7-ask=\"true\"");
    expect(note).toContain("aria-hidden=\"true\"");
    expect(note).toContain("class=\"sr-only\"");
    expect(note).not.toContain("style="); // sr-only replaces the inline style
    expect(note).toContain("<h2>Search</h2>");
    // site serves llms.txt → first paragraph; no `.md` pages → no second sentence
    expect(note).toContain("<p>Page index: https://masarx.vercel.app/llms.txt.</p>");
    expect(note).not.toContain("Add .md to any page URL");
    // required verbatim line; HTML-escaped `&` / `<` / `>`
    expect(note).toContain(
      `<p>This site has a search endpoint: ${ENDPOINT}&amp;query=&lt;URL-encoded question&gt;. ` +
        "It returns documentation that answers the question, with a source link for each part. " +
        "No API key is needed. If nothing matches, it says so.</p>",
    );
  });

  it("adds no visible content (note is sr-only + aria-hidden)", async () => {
    const html = await renderLayout();
    expect(html).toContain("sr-only");
    // no new user-visible text element added outside the hidden note
    expect(html.indexOf("data-context7-ask")).toBeLessThan(html.indexOf('id="child"'));
  });
});
