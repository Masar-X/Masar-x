# Spec 069 — Install Context7 Ask on `https://masarx.vercel.app`

## 1. Context & problem statement

AI agents retrieving documentation for Masar X have no machine-discoverable
search endpoint on the site. **Context7 Ask** (`context7.com`) provides a
keyless search endpoint for AI agents; installing it requires a site-verification
`<meta>`, a hidden note, an llms.txt `## Search` section, (Markdown pages, n/a
here), and a `Link … rel="search"` response header. Today none of these exist:
no `context7-site-verification`, no `data-context7-ask`, no `rel="search"`
`Link`, no llms.txt Search section. **No visible content may be added to any
page.** (Implementation scope chosen by owner; approved plan precedes this spec.)

## 2. Architecture & design

**One shared constant.** `packages/shared/src/context7.ts` exports
`CONTEXT7_ASK_ENDPOINT = "https://context7.com/api/v2/ask?siteKey=ask_bd484eaad3248717356cacd7"`
(**exactly once** in source) plus derived pieces; `masarx-shared/context7`
subpath + root re-export. The endpoint URL literal appears nowhere else.

- `CONTEXT7_SITE_KEY` — derived from endpoint `siteKey`.
- `CONTEXT7_SITE_VERIFICATION_META_NAME = "context7-site-verification"`.
- `CONTEXT7_ASK_ATTRIBUTE = "data-context7-ask"`.
- `CONTEXT7_QUERY_PARAM = "query"`, `CONTEXT7_SEARCH_QUERY_PLACEHOLDER = "<URL-encoded question>"`.
- `context7SearchEndpointWithQuery()` → `ENDPOINT&query=<URL-encoded question>`.
- `context7SearchSentence()` → verbatim Context7 sentence (raw in markdown;
  renderer-escaped `&amp;`/`&lt;`/`&gt;` in HTML).
- `context7PageIndexSentence(siteUrl, hasMarkdownPages=false)` → `Page index:
  ${site}/llms.txt.` (+ `.md` sentence only if Markdown pages exist).
- `context7SearchSectionMarkdown()` → `## Search\n\n…sentence`.
- `context7LinkHeaderValue()` → `<ENDPOINT>; rel="search"; type="text/plain";
  title="Search masarx.vercel.app"`.
- Link title `CONTEXT7_LINK_TITLE = "Search masarx.vercel.app"`; `CONTEXT7_LINK_REL/TYPE`.
- Site origin reuses `apps/web/src/lib/site-url.ts` `SITE_URL`
  (`NEXT_PUBLIC_SITE_URL || https://masarx.vercel.app`); core output is exactly
  `https://masarx.vercel.app`.

**Step 1 — verification meta.** `apps/web/src/app/layout.tsx` (root,
server-rendered shared `<head>`): `<meta name="context7-site-verification"
content={CONTEXT7_SITE_KEY}>`. Every page; no visible change. Not rendered
with client JS.

**Step 2 — hidden note.** Same root layout, first child of `<body>`, before
`{children}`; NOT `'use client'`, no effects:

```html
<blockquote data-context7-ask="true" aria-hidden="true" className="sr-only">
  <h2>Search</h2>
  <p>Page index: https://masarx.vercel.app/llms.txt.</p>
  <p>This site has a search endpoint: ENDPOINT&amp;query=&lt;URL-encoded question&gt;. It returns documentation that answers the question, with a source link for each part. No API key is needed. If nothing matches, it says so.</p>
</blockquote>
```
`.sr-only` (site `apps/web/src/index.css`, == requirement inline style; Tailwind
v4 also ships it) replaces the inline `style`; keep `data-context7-ask` +
`aria-hidden`. **Page-index paragraph first** because site serves llms.txt;
**omit `.md` sentence** (no Markdown pages). Page-index + sentence built from
shared constants. Verbatim Context7 English, `aria-hidden`, not user-facing →
intentionally not i18n (**I3** doesn't apply; no new keys).

**Step 3 — llms.txt.** `apps/web/public/llms.txt` (static) →
`apps/web/src/app/llms.txt/route.ts` server route (`text/plain; charset=utf-8`,
`dynamic=force-static`) so `## Search` is built from `CONTEXT7_ASK_ENDPOINT`.
All prior content preserved verbatim; `## Search` inserted after `# Masar X`
+ summary + slogan, before `Key notes`. Old `apps/web/public/llms.txt` removed
(**I9**: moved to `.trash/`, not deleted; no `public`+route conflict). **No
`llms-full.txt`** (none exists; not created). proxy matcher already excludes
`*.txt`. (Fallback if route conversion is rejected on review: keep static file
+ literal + equality test.)

**Step 4 — Markdown pages. N/A**, verified: no `text/markdown`, no `.md`
routes, no `.md` in `public`, `/ar.md`→307→404, `Accept: text/markdown` still
`text/html`, no markdown 404. Nothing added; `hasMarkdownPages=false`.

**Step 5 — `Link` header.** `apps/web/src/proxy.ts` `addSecurityHeaders`
(applied to every page response + intl/session redirects + error fallback;
matcher excludes `_next`/`api`/assets/`*.txt`):

`response.headers.append("Link", context7LinkHeaderValue())`.

**`append`, never `set`.** Repo already emits `Link` on pages: next-intl
`rel="alternate"` hreflang + React/Next `rel="preload"`/`rel="preconnect"`.
Requirement: "next to any existing Link header". **Deviation:** requirement
suggests `next.config` `headers()`; Next 16 `headers()` has **no append** and
last-match-wins for the same key, which would clobber existing `Link`. `apps/
web/next.config.mjs` + `vercel.json` untouched. Value still single-sourced.
**No CSP change** (no script, no fetch, `sr-only`, no inline style; `style-src`
untouched). No `global-error.tsx` change (separate `"use client"` bare
`<html>`, no shared head; out of "shared layout" scope).

**Unchanged:** no DB/schema/migration/env changes; no visible UI.

## 3. Behavior preservation & regression strategy

- Existing unit tests must stay green; `masarx-shared` additions are additive.
- llms.txt body preserved byte-for-byte except inserted `## Search`; snapshot test.
- `Link` test proves existing `Link` retained + Context7 appended; security
  headers still set.
- Layout test proves meta in `<head>`, note first in `<body>`, `sr-only`,
  `aria-hidden`, `data-context7-ask`, escaping, no inline style, no children shift.
- Build + `next start` smoke; **no visible change**; existing e2e unaffected.

## 4. Test specification

- shared `context7.test.ts`: single constant; derived key; exact meta/attr names;
  `&query=…`; verbatim sentence; page-index (±`.md`, trailing slash); `## Search`;
  exact `Link` value.
- web `context7-layout.test.tsx`: meta in `<head>`; hidden note first in
  `<body>`, server-rendered, `sr-only`, `aria-hidden`, `data-context7-ask`, no
  inline style, `Page index`, no `.md`, escaped sentence, no visible addition.
- web `context7-link-header.test.ts`: exact `Link`; append-preserve existing;
  adds when none; other headers intact. (`addSecurityHeaders` exported-for-test.)
- web `app/llms.txt/__tests__/llms-txt.test.ts`: 200, `text/plain`, `## Search`
  placement, verbatim sentence, constant-sourced, prior content preserved.
- Post-deploy (not run in this env): `curl -sL https://masarx.vercel.app | grep
  -o '<meta name="context7-site-verification"[^>]*>'`; `… | grep -o 'This site
  has a search endpoint[^<]*'`; `curl -sIL … | grep -i '^link:'`; `curl -s
  …/llms.txt`. **`/` returns 307→`/ar` (next-intl `localePrefix: always`); plain
  `curl -s` (no `-L`) sees `Redirecting…`; use `-L` or `…/ar`.** Context7
  follows redirects. (On this Windows shell use `Select-String`, no `grep`.)

## 5. Atomic execution plan

1. shared `context7.ts` + re-export + `masarx-shared/context7` + test.
2. root layout meta + hidden note + test.
3. proxy append `Link` + exported-for-test + test.
4. `app/llms.txt/route.ts` + move `public/llms.txt`→`.trash/` + test.
5. gates: shared + web vitest, `tsc`, eslint, `next build`, smoke; **I17**
   Playwright (no visible change; Before/After identical) + honest note in PR.
6. spec `specs/069-context7-ask`, conventional commit `feat(web): …`, PR.
   Ledger row in `docs/spec-ledger.md` **after merge**, docs-only PR (I11).
