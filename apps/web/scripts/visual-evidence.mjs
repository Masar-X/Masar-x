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
// A third route field (`|first-run`) seeds the same mocked Supabase session
// cookie and all-null academic profile used by e2e/helpers/auth.ts, so the
// authenticated first-run opening screen (#527) can be captured with no
// production preview backdoor.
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

// "name|path[|seed]" pairs, comma-separated; override with ROUTES for
// route-specific evidence on a touched-flow PR.
const ROUTES = (
  process.env.ROUTES ??
  [
    "home-ar|/ar",
    "home-en|/en",
    "trw-ar|/ar/trw",
    "trw-en|/en/trw",
    "opening-ar|/ar/onboarding/academic|first-run",
    "opening-en|/en/onboarding/academic|first-run",
  ].join(",")
)
  .split(",")
  .map((entry) => {
    const [name, path, seed] = entry.split("|");
    return { name, path, seed };
  });

mkdirSync(OUT, { recursive: true });

// --no-proxy-server: localhost reachability on the owner's dev host fails
// through proxy paths (01-gotchas.md / 12-e2e-testing.md); a no-op on CI.
const browser = await chromium.launch({ args: ["--no-proxy-server"] });

const USER_ID = "00000000-0000-4000-8000-00000000e527";

function b64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString("base64url");
}

/** Seed a client-truth-only first-run student session (e2e/helpers/auth.ts). */
async function seedFirstRunStudent(page, base) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  if (!supabaseUrl) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL is required for |first-run visual-evidence captures",
    );
  }
  const ref = new URL(supabaseUrl).hostname.split(".")[0];
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresIn = 60 * 60 * 24 * 30;
  const session = {
    access_token: `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({
      sub: USER_ID,
      exp: nowSec + expiresIn,
      aud: "authenticated",
      role: "authenticated",
    })}.mock-signature`,
    token_type: "bearer",
    expires_in: expiresIn,
    expires_at: nowSec + expiresIn,
    refresh_token: "mock-refresh-token",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "e2e-user@example.com",
      phone: "",
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: { full_name: "E2E User" },
      identities: [],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
  };

  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/platform_settings*", (route) =>
    route.fulfill({ json: { key: "default_semester", value: "1" } }),
  );
  await page.route("**/rest/v1/profiles*", (route) =>
    route.fulfill({
      json: { id: USER_ID, level: null, semester: null, department_id: null },
    }),
  );
  await page.route("**/auth/v1/token?*", (route) =>
    route.fulfill({ json: session }),
  );
  await page.route("**/auth/v1/user", (route) =>
    route.fulfill({ json: session.user }),
  );
  await page.route("**/api/auth/sync", (route) =>
    route.fulfill({ json: { ok: true } }),
  );
  await page.context().addCookies([
    {
      name: `sb-${ref}-auth-token`,
      value: `base64-${b64url(session)}`,
      domain: new URL(base).hostname,
      path: "/",
    },
  ]);
}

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
    // Public routes share one clean context.
    const publicRoutes = ROUTES.filter((route) => !route.seed);
    if (publicRoutes.length > 0) {
      const page = await browser.newPage({
        deviceScaleFactor: 1,
        ...context,
      });
      for (const { name, path } of publicRoutes) {
        await page.goto(BASE + path, { waitUntil: "load", timeout: 45000 });
        await page.waitForTimeout(SETTLE_MS); // let client hydration settle
        const file = join(OUT, `${name}-${context.label}.png`);
        await page.screenshot({ path: file, fullPage: true });
        console.log("saved", file, "<-", BASE + path);
        saved += 1;
      }
      await page.context().close();
    }

    // Seeded (authenticated first-run) routes get a fresh context each so
    // the dismissal/localStorage and session cookie cannot leak between shots.
    for (const { name, path, seed } of ROUTES.filter((route) => route.seed)) {
      if (seed !== "first-run") {
        throw new Error(`Unknown visual-evidence seed mode: ${seed}`);
      }
      const page = await browser.newPage({
        deviceScaleFactor: 1,
        ...context,
      });
      await seedFirstRunStudent(page, BASE);
      await page.goto(BASE + path, { waitUntil: "load", timeout: 45000 });
      await page.waitForTimeout(SETTLE_MS);
      await page.getByTestId("onboarding-opening").waitFor({ timeout: 30000 });
      const file = join(OUT, `${name}-${context.label}.png`);
      await page.screenshot({ path: file, fullPage: false });
      console.log("saved", file, "<-", BASE + path);
      saved += 1;
      await page.context().close();
    }
  }

  console.log(`done: ${saved} screenshots in ${OUT}`);
} finally {
  await browser.close();
}
