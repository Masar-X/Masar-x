import { describe, expect, it } from "vitest";

import { CONTEXT7_ASK_ENDPOINT } from "masarx-shared/context7";

import { GET } from "../route";

// Context7 Ask (spec 069), step 3: `## Search` section, built from the one
// shared endpoint constant; pre-existing content preserved; text/plain.
describe("GET /llms.txt (spec 069)", () => {
  it("serves text/plain with a `## Search` section near the top, after title + summary", async () => {
    const res = GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");

    const body = await res.text();

    // title + summary first
    expect(body.startsWith("# Masar X\n\n> Masar X — Integrated University Learning Platform")).toBe(true);

    // `## Search`, after summary, before `Key notes`, with required sentence
    const searchIdx = body.indexOf("## Search");
    const summaryIdx = body.indexOf("Your university, one path.");
    const keyNotesIdx = body.indexOf("Key notes for LLMs/agents:");
    expect(searchIdx).toBeGreaterThan(summaryIdx);
    expect(searchIdx).toBeLessThan(keyNotesIdx);
    expect(body).toContain(
      `This site has a search endpoint: ${CONTEXT7_ASK_ENDPOINT}&query=<URL-encoded question>. ` +
        "It returns documentation that answers the question, with a source link for each part. " +
        "No API key is needed. If nothing matches, it says so.",
    );

    // endpoint sourced from the one constant; raw `&query=` in markdown
    expect(body).toContain(`${CONTEXT7_ASK_ENDPOINT}&query=`);

    // pre-existing content preserved
    for (const snippet of [
      "## Project docs",
      "## Key app routes",
      "## Supabase (backend)",
      "## Optional",
      "[Home](/): Main landing/dashboard.",
      "Slogan: \"Your university, one path.\"",
    ]) {
      expect(body).toContain(snippet);
    }
  });
});
