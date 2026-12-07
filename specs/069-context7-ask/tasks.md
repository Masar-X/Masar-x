# Tasks — spec 069 Context7 Ask

- [x] shared `packages/shared/src/context7.ts`, single `CONTEXT7_ASK_ENDPOINT`, derived values, re-export, `masarx-shared/context7`
- [x] root `apps/web/src/app/layout.tsx`: server-rendered `<meta name="context7-site-verification">` + sr-only `<blockquote data-context7-ask>` first in `<body>`; no visible change; not client JS
- [x] `apps/web/src/proxy.ts`: `addSecurityHeaders` appends `Link <ENDPOINT>; rel="search"; type="text/plain"; title="Search masarx.vercel.app"`, preserve existing `Link`; exported-for-test
- [x] `apps/web/src/app/llms.txt/route.ts`: generated `/llms.txt`, `## Search`, single-sourced, preserve content; move `public/llms.txt`→`.trash/` (I9); no `llms-full.txt`; Markdown-pages step N/A
- [x] tests: shared + layout + Link + llms.txt
- [x] gates: shared+web vitest, tsc, eslint, `next build`, smoke
- [x] I17 Playwright + Before/After (no visible change) — see PR
- [x] spec `specs/069-context7-ask`, conventional commit, PR
- [ ] ledger `docs/spec-ledger.md` row — **after merge**, docs-only PR (I11)
