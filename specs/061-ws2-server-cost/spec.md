# Spec 061: WS2 per-request server cost wave (perf-audit umbrella #288)

> Status: owner-directed — the owner picked WS2 from #288's queue (backlog order 2026-11-29: #288 → #286 → #277, after #285 landed). Refs #288 (umbrella stays open: WS3 item 4, the quiz-play LCP attribution pass and T-021 remain).
> Numbering: derived from disk — `specs/` ends at `060-ws1-payload-hydration`; next free number = 061.
> Baseline: audit dated 2026-11-02; every file/line claim below re-verified against `main` @ `731eecb` in this worktree (2026-11-29).

## 1. Context & problem statement

WS2's audit items with their re-verified state (superseded items get ticked on #288, not re-specced):

1. **MID-2 auth dedupe** — LANDED via spec-033 Track C: `getCachedUser` is React-`cache()`-deduped across the locale + admin layouts (`apps/web/src/lib/supabase/server.ts:45-59`), one auth roundtrip per render pass.
2. **QUERY-1 serialized layout chain** — LANDED via spec-033 Track C: `[locale]/layout.tsx:89-93` runs `Promise.all([getMessages, getCachedUser, getRepoStars])`.
3. **MID-3 / PKG-3a i18n `fs` fallback** — LANDED via spec-033 Track D: `apps/web/src/i18n/request.ts` keeps fs/path behind dynamic dev-only imports (`turbopackIgnore`); the production disk read is gone (verified on disk — the audit predates the fix).
4. **MID-1 proxy `getClaims()` local JWT verification** — BLOCKED, out of scope: the signing-keys probe (2026-11-29, Management API `/config/auth/signing-keys`) shows the CORE project's legacy **HS256 key in_use** and the **ES256 key in standby** — tokens are symmetric-signed, so `getClaims()` would fall back to the same per-request network call until the owner promotes the asymmetric key. Recorded on #288 as the owner runbook item; the one-line proxy switch becomes a follow-up once the key flips.
5. **The remaining live finding — the admin-layout re-gate**: `apps/web/src/app/[locale]/admin-dashboard/layout.tsx:32-40` still runs its own `admins` table query on **every admin-dashboard render**, duplicating the proxy's gate (`apps/web/src/lib/supabase/proxy.ts:89-108`), which already resolves admin status metadata-first with an admins-table fallback. Spec 060 deliberately left this surface to WS2 ("No admin-layout re-gate changes — the server gate stays untouched (WS2 owns MID-2's dedupe)", spec 060 §3).

The duplicate query costs one PostgREST roundtrip per admin render, and it is a second source of truth that can disagree with the proxy: the proxy treats `app_metadata.role` as authoritative, while the layout requires an `admins` row — a metadata-role admin without a row passes the proxy and then gets bounced to `/unauthorized` by the layout.

## 2. Architecture & design

### 2.1 Single admin gate (proxy-authoritative)

- `admin-dashboard/layout.tsx` drops the `admins` re-query, the `/unauthorized` redirect and the `createClient` import. The layout keeps only `getCachedUser()` → `redirect(/${locale}/login)` when null — that call is free (React `cache()` dedupes it with the locale layout's call in the same render pass) and preserves the anonymous gate contract asserted by `e2e/admin-gate.spec.ts`.
- Justification for trusting the proxy: `app_metadata.role` is server-synced from `public.admins` by the baseline's security-definer functions (`supabase/migrations/20261031000000_baseline.sql:1798-1816` — `raw_app_meta_data` set on grant, stripped on revoke), so the metadata check the proxy performs first is authoritative.
- Behavior notes: (a) metadata-role admins without an `admins` row no longer get bounced to `/unauthorized` — the two gates now agree by construction; (b) admins-row admins without a metadata role keep working through the proxy's fallback, unchanged; (c) anonymous visitors are still redirected (proxy first, layout redirect retained as the free backstop).

### 2.2 Test updates

- New unit test `apps/web/src/app/[locale]/admin-dashboard/__tests__/layout.test.ts` on the shared chain-recording Supabase mock (`src/test/mocks/supabase.ts`, spec-040 W5 pattern): asserts (1) an admin render issues **zero** `from("admins")` calls (before the change: exactly one per render), (2) an admins-row admin without a metadata role renders with zero `admins` calls too (the re-gate is gone either way), (3) the anonymous render still redirects to `/${locale}/login`; `react.cache` is passed through in the test so the module-level memo cannot leak between cases.
- `e2e/admin-gate.spec.ts`'s doc comment cites the layout as the non-admin gate — updated to proxy-authoritative wording (test-side edit only; the asserted redirect contract is unchanged).

## 3. Non-goals

- MID-1 (`getClaims()` in the proxy) — blocked on the owner's ES256 key promotion; runbook lives on #288.
- The proxy's per-request `getUser()` and its transition-period fallback queries stay untouched.
- No WS3/WS5/WS7 items; no quiz-play LCP attribution pass.

## 4. Verification (done when)

- New layout unit test green (zero `admins` calls + anonymous redirect preserved).
- `pnpm --filter web test` (vitest) green; `pnpm --filter web typecheck` + `lint` exit 0.
- `pnpm --filter web test:e2e -- admin-gate.spec.ts` green.
- CI: all required checks + Vercel green on the PR; squash merge after `gh pr update-branch`.
