// Visual-evidence capture for the zero-bloat PR media policy
// (AGENTS.md I17 / docs/agents/references/14-docs-media.md).
//
// Captures full-page screenshots of the public pages against a RUNNING
// production server (`next start`) and writes them to OUT_DIR. The folder is
// uploaded by .github/workflows/visual-evidence.yml as a 14-day artifact —
// never committed to git.
//
// Usage:
//   node apps/web/scripts/visual-evidence.mjs                       # defaults
//   BASE_URL=http://127.0.0.1:3100 OUT_DIR=shots node apps/web/scripts/visual-evidence.mjs
//   ROUTES="home-ar|/ar,home-en|/en" node apps/web/scripts/visual-evidence.mjs
//
// The screen-capture contract ("what a real screenshot is") lives in
// docs/media/README.md — this script is for PR-tree evidence, not for
// authored documentation assets.

import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

// Resolve playwright from the monorepo install (hoisted at the root — see
// 01-gotchas.md §10); works when invoked from the repo root or apps/web.
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const OUT = resolve(process.env.OUT_DIR ?? "visual-evidence");
const SETTLE_MS = Number(process.env.SETTLE_MS ?? 1500);

// "name|path" pairs, comma-separated; override with ROUTES for
// route-specific evidence on a touched-flow PR.
const ROUTES = (
  process.env.ROUTES ??
  [
    "home-ar|/ar",
    "home-en|/en",
    "trw-ar|/ar/trw",
    "trw-en|/en/trw",
    "materials-ar|/ar/materials",
  ].join(",")
)
  .split(",")
  .map((entry) => {
    const [name, path] = entry.split("|");
    return { name, path };
  });

mkdirSync(OUT, { recursive: true });

// --no-proxy-server: localhost reachability on the owner's dev host fails
// through proxy paths (01-gotchas.md / 12-e2e-testing.md); a no-op on CI.
const browser = await chromium.launch({ args: ["--no-proxy-server"] });

try {
  const contexts = [
    { label: "desktop", viewport: { width: 1280, height: 900 } },
    {
      label: "mobile",
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    },
  ];

  let saved = 0;
  for (const context of contexts) {
    const page = await browser.newPage({
      deviceScaleFactor: 1,
      ...context,
    });
    for (const { name, path } of ROUTES) {
      await page.goto(BASE + path, { waitUntil: "load", timeout: 45000 });
      await page.waitForTimeout(SETTLE_MS); // let client hydration settle
      const file = join(OUT, `${name}-${context.label}.png`);
      await page.screenshot({ path: file, fullPage: true });
      console.log("saved", file, "<-", BASE + path);
      saved += 1;
    }
    await page.context().close();
  }

  console.log(`done: ${saved} screenshots in ${OUT}`);
} finally {
  await browser.close();
}
