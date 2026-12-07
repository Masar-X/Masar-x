/**
 * Context7 Ask (spec 069) — single shared source of truth.
 *
 * Context7 site verification, the hidden agent note, the `## Search` section
 * in `llms.txt`, and the `Link … rel="search"` response header are ALL built
 * from `CONTEXT7_ASK_ENDPOINT`. The endpoint URL appears exactly once in
 * source; everything else is derived. Nothing here is user-visible and nothing
 * is rendered with client-side JavaScript.
 *
 * Context7 itself is reached only by AI agents; no key, no fetch, no CSP change.
 */

/** THE one shared constant. Every Context7 surface below is built from it. */
export const CONTEXT7_ASK_ENDPOINT =
  "https://context7.com/api/v2/ask?siteKey=ask_bd484eaad3248717356cacd7";

/** Name of the query parameter carrying the user's question. */
export const CONTEXT7_QUERY_PARAM = "query";

/** Placeholder rendered in place of the (URL-encoded) question. */
export const CONTEXT7_SEARCH_QUERY_PLACEHOLDER = "<URL-encoded question>";

/** `name` attribute of the verification `<meta>`. */
export const CONTEXT7_SITE_VERIFICATION_META_NAME = "context7-site-verification";

/** `data-*` attribute marking the hidden note. */
export const CONTEXT7_ASK_ATTRIBUTE = "data-context7-ask";

/** `Link` header parts. */
export const CONTEXT7_LINK_REL = "search";
export const CONTEXT7_LINK_TYPE = "text/plain";
/** Exact required title. */
export const CONTEXT7_LINK_TITLE = "Search masarx.vercel.app";

const endpointUrl = new URL(CONTEXT7_ASK_ENDPOINT);

/**
 * Context7 site key (`siteKey` query param), DERIVED from
 * `CONTEXT7_ASK_ENDPOINT`. Also the verification `<meta>` `content`.
 */
export const CONTEXT7_SITE_KEY: string = endpointUrl.searchParams.get("siteKey") ?? "";

/**
 * Strip trailing slashes so `${site}/llms.txt` never doubles up.
 *
 * Loop-based, no regex: CodeQL flags `replace(/\/+$/, …)` fed request-shaped
 * data as `js/polynomial-redos` (the PR #440 CodeQL gate), while an
 * `endsWith` loop is behaviorally identical for a build-time site constant.
 */
function trimTrailingSlash(siteUrl: string): string {
  let base = siteUrl;
  while (base.endsWith("/")) {
    base = base.slice(0, -1);
  }
  return base;
}

/** Endpoint plus `&query=<URL-encoded question>`. */
export function context7SearchEndpointWithQuery(): string {
  return `${CONTEXT7_ASK_ENDPOINT}&${CONTEXT7_QUERY_PARAM}=${CONTEXT7_SEARCH_QUERY_PLACEHOLDER}`;
}

/**
 * Required verbatim Context7 sentence. Emitted raw in markdown; in HTML
 * output `&`, `<`, `>` are escaped by the renderer (`&amp;`, `&lt;`, `&gt;`).
 */
export function context7SearchSentence(): string {
  return (
    `This site has a search endpoint: ${context7SearchEndpointWithQuery()}. ` +
    "It returns documentation that answers the question, with a source link for each part. " +
    "No API key is needed. If nothing matches, it says so."
  );
}

/**
 * llms.txt page-index paragraph for the hidden note / markdown Search section.
 * Second sentence (`.md` pages) only when the site serves Markdown pages.
 */
export function context7PageIndexSentence(siteUrl: string, hasMarkdownPages = false): string {
  const base = `Page index: ${trimTrailingSlash(siteUrl)}/llms.txt.`;
  return hasMarkdownPages ? `${base} Add .md to any page URL for its Markdown.` : base;
}

/** `## Search` section for `llms.txt` / `llms-full.txt`. */
export function context7SearchSectionMarkdown(): string {
  return `## Search\n\n${context7SearchSentence()}`;
}

/** `Link` header value (append, never replace an existing `Link`). */
export function context7LinkHeaderValue(): string {
  return (
    `<${CONTEXT7_ASK_ENDPOINT}>; ` +
    `rel="${CONTEXT7_LINK_REL}"; ` +
    `type="${CONTEXT7_LINK_TYPE}"; ` +
    `title="${CONTEXT7_LINK_TITLE}"`
  );
}
