# Spec 065: `masnu-x` faculty preset — MASNU-X naming (doc-02) (#348)

> Status: owner-directed 2026-11-29 (MASNU-X Vercel wiring, #348's agent step). Refs #348.
> Numbering: derived from disk — `specs/` ends at `064-electron-4491`; next free number = 065.
> Baseline: `sandbox/masarx-masnu-plan/02-masnu-naming.md` (🔒 DECIDED 2026-11-21); `tenants/masnu-x/tenant.config.json` (displayName ar `ماسنو اكس` / en `MASNU-X`; Supabase ref `rmrzedtoghygshfhxqfp`).

## 1. Context & problem statement

#348's live checklist (2026-11-29 comment, owner-ratified) assigns the agent the doc-02 preset landing as the code step of the MASNU-X deployment: the Vercel project sets `NEXT_PUBLIC_FACULTY=masnu-x`, which today resolves to **unknown** (falls back to core with a dev warn). doc-02's decision: the preset id is `masnu-x`, **replacing** the `fcai-asnu` placeholder (no alias), `promptPlatformName` = "MASNU-X" (en) / "ماسنو اكس" (ar), and the edge allowlist updates in lockstep (its drift-guard test asserts edge ids === `FACULTY_PRESET_IDS`).

No deployment uses `fcai-asnu` (the faculty Vercel project does not exist yet), so removal is safe; unknown values degrade to core branding by the null-safe resolver (faculties.ts:46-60).

## 2. Architecture & design

- `packages/shared/src/branding/faculties.ts`: `FACULTY_PRESET_IDS = ["masnu-x", "bis"]`; doc-comment examples updated.
- `faculty.json` (ar/en) per the tenant registry: ar `displayName`/`promptPlatformName` = `ماسنو اكس`, en = `MASNU-X`; latin `titleSuffix` mirrors the spec-052 pattern; `poweredBy` unchanged ("Powered by Masar X" per §9); ar `seoTitle` names جامعة أسيوط الأهلية.
- Edge `supabase/functions/ai-chat/pure.ts`: `AI_CHAT_FACULTY_PLATFORMS` gains `'masnu-x': 'MASNU-X'`, drops `'fcai-asnu'` — exact-match allowlist; the uppercase `MASNU-X` string still degrades to core and the tests pin that (no normalization, spec 055 contract).
- Fixture/docs sweep: faculties resolver tests, prompt-brand tests, ai-chat + ai route tests, assistant-prompt + FooterBrand fixtures, `.env.example` faculty comment, `docs/SETUP.md`, `docs/BRANDING.md` §9 amendment (dated rename note), `tenants/README.md` status line. Historical references (spec-ledger rows, `specs/052|055` text, INVENTORY) stay untouched.

## 3. Non-goals

- Vercel provisioning, edge-function deploys, secrets, and tenant auth config (the rest of #348 — post-merge steps in the same track). `public/faculties/masnu-x/` asset folder (doc-01). BIS naming (#289). Tenant data migration (doc-08, separate later task).

## 4. Verification (done when)

- Shared vitest green (resolver round-trip incl. the swapped id, promptPlatformName shape over the new table); web vitest green (prompt-brand ar/en values, ai-chat facultyId injection, ai/chat prompt substitution, FooterBrand fixture); desktop/web tsc clean; the deno drift-guard test passes in CI (edge ids === shared ids).
- CI: all required checks + Vercel green; squash merge after `gh pr update-branch`.
