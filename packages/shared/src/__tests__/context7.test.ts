import { describe, expect, it } from "vitest";

import {
  CONTEXT7_ASK_ATTRIBUTE,
  CONTEXT7_ASK_ENDPOINT,
  CONTEXT7_LINK_REL,
  CONTEXT7_LINK_TITLE,
  CONTEXT7_LINK_TYPE,
  CONTEXT7_QUERY_PARAM,
  CONTEXT7_SEARCH_QUERY_PLACEHOLDER,
  CONTEXT7_SITE_KEY,
  CONTEXT7_SITE_VERIFICATION_META_NAME,
  context7LinkHeaderValue,
  context7PageIndexSentence,
  context7SearchEndpointWithQuery,
  context7SearchSectionMarkdown,
  context7SearchSentence,
} from "../context7";

// The Context7 endpoint URL must appear EXACTLY ONCE in source; every
// emission is derived from CONTEXT7_ASK_ENDPOINT.
const ENDPOINT = "https://context7.com/api/v2/ask?siteKey=ask_bd484eaad3248717356cacd7";

describe("Context7 Ask shared contract (spec 069)", () => {
  it("keeps the endpoint URL in one shared constant", () => {
    expect(CONTEXT7_ASK_ENDPOINT).toBe(ENDPOINT);
  });

  it("derives the site key from the endpoint, not a second literal", () => {
    expect(CONTEXT7_SITE_KEY).toBe("ask_bd484eaad3248717356cacd7");
    expect(ENDPOINT).toContain(`siteKey=${CONTEXT7_SITE_KEY}`);
  });

  it("exposes the verification meta name + attribute + link parts", () => {
    expect(CONTEXT7_SITE_VERIFICATION_META_NAME).toBe("context7-site-verification");
    expect(CONTEXT7_ASK_ATTRIBUTE).toBe("data-context7-ask");
    expect(CONTEXT7_QUERY_PARAM).toBe("query");
    expect(CONTEXT7_SEARCH_QUERY_PLACEHOLDER).toBe("<URL-encoded question>");
    expect(CONTEXT7_LINK_REL).toBe("search");
    expect(CONTEXT7_LINK_TYPE).toBe("text/plain");
    expect(CONTEXT7_LINK_TITLE).toBe("Search masarx.vercel.app");
  });

  it("appends `&query=<URL-encoded question>` to the endpoint", () => {
    expect(context7SearchEndpointWithQuery()).toBe(`${ENDPOINT}&query=<URL-encoded question>`);
  });

  it("produces the required verbatim search sentence", () => {
    expect(context7SearchSentence()).toBe(
      `This site has a search endpoint: ${ENDPOINT}&query=<URL-encoded question>. ` +
        "It returns documentation that answers the question, with a source link for each part. " +
        "No API key is needed. If nothing matches, it says so.",
    );
  });

  it("builds the page-index line; `.md` sentence only when markdown pages exist", () => {
    expect(context7PageIndexSentence("https://masarx.vercel.app")).toBe(
      "Page index: https://masarx.vercel.app/llms.txt.",
    );
    expect(context7PageIndexSentence("https://masarx.vercel.app/")).toBe(
      "Page index: https://masarx.vercel.app/llms.txt.",
    );
    expect(context7PageIndexSentence("https://masarx.vercel.app", true)).toBe(
      "Page index: https://masarx.vercel.app/llms.txt. Add .md to any page URL for its Markdown.",
    );
  });

  it("builds the `## Search` markdown section for llms.txt", () => {
    expect(context7SearchSectionMarkdown()).toBe(`## Search\n\n${context7SearchSentence()}`);
  });

  it("builds the exact `Link` header value", () => {
    expect(context7LinkHeaderValue()).toBe(
      `<${ENDPOINT}>; rel="search"; type="text/plain"; title="Search masarx.vercel.app"`,
    );
  });
});
