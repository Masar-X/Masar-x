# Spec 064: electron 44.4.5 → 44.9.1 + desktop 0.7.0 release prep (#286)

> Status: owner-directed (backlog order 2026-11-29: #288 → #286 → #277). Refs #286.
> Numbering: derived from disk — `specs/` ends at `063-ws7-render-hygiene`; next free number = 064.
> Baseline: issue #286 (filed 2026-11-22); facts re-verified against `main` (`af09544`) and the live GitHub security/release state (2026-11-29).

## 1. Context & problem statement

Lane D (dependencies + release). The electron bump rides the desktop release that also validates the #257 override rewrite against the real build chain, and clears the four open electron advisories. Live facts at speccing time:

- `apps/desktop/package.json` pins `"electron": "44.4.5"` exact (I6). Open dependabot alerts: #328/#330 (CVE-2026-113798 — `pointerLock` permission requests attributed to the top-level frame instead of the requesting frame, medium, patched `44.5.0`) and #329/#331 (CVE-2026-115570 — compromised eMudhra intermediate certificates blocked at the Chromium/Node TLS layer, high, patched `44.9.1`). **`44.9.1` clears all four.**
- **Release-number supersession**: #286 says "desktop 0.6.2", but main is already version `0.7.0` across all six manifests (T-013 parity gate, PR #357) and no `v0.7.0` release exists — the bump rides **0.7.0** (the tag must match `apps/desktop/package.json` per release.yml convention; zero manifest churn). The issue number predates the T-013 alignment.
- **Side-finding**: `v0.6.1` was never tagged (GitHub releases = `v0.6.0-test.1` / `v0.5.9` / `v0.5.7`), so `/releases/latest` has resolved to the September v0.5.9 builds since 2026-11-17 despite PR #229's stable-channel prep. The 0.7.0 release heals the download surface.
- The overrides under validation (root `package.json`): `app-builder-lib@25.1.8 → 26.18.0` + `builder-util-runtime@9.2.10 → 9.7.0` (the latter feeds `electron-updater`, covered by the desktop updater tests). Live install observation: `unmet peer electron-builder-squirrel-windows@26.18.0: found 25.1.8` — pre-existing (the #257 rewrite forces app-builder-lib 26 under the 25.1.8 plugin); the squirrel plugin is a dormant optional peer — `electron-builder.yml` configures only `nsis` + `portable` targets, so the mismatch never executes. The release build is the #257 validation vehicle.
- `release.yml` (triggers on a `v*` tag push): `pnpm --filter web build` → `pnpm --filter desktop run build:all` → electron-builder publishes the stable GitHub release (installers + `latest.yml`). No signing secrets configured (owner lane). CI cannot exercise this path — hence the release itself is the validation #257 deferred.

## 2. Architecture & design

### 2.1 The bump (agent PR)

- `"electron": "44.4.5"` → `"44.9.1"` (exact, I6) in `apps/desktop/package.json`; the lockfile refreshes via a real `pnpm install` (`electron` stays in the `pnpm-workspace.yaml` `onlyBuiltDependencies` allowlist, so the postinstall binary download runs). Same-line patch span (44.5.0–44.9.1), no API change expected; desktop typecheck verifies.
- CHANGELOG: the stale `## [0.7.0] - 2026-09-26` section (mobile-only, misdated, ordering broken against 0.6.1) becomes the release section — date corrected to 2026-11-29, the `## [Unreleased]` web content folds in (Keep a Changelog release step: the 0.7.0 installer bundles exactly that web delta), plus the desktop electron bullets. A fresh empty `## [Unreleased]` heading stays as the T-013 gate's anchor (future feat/fix PRs add their own bullets).
- Current-state doc sweep only: `docs/agents/references/01-gotchas.md` §11 example pin, `docs/agents/references/02-release-pipeline.md` release.yml recap, `docs/desktop-readiness.md` preamble. Historical references (CHANGELOG 0.6.0 line, specs, perf-audit findings) untouched.

### 2.2 Pre-release validation (agent, local — owner-approved in the plan)

Local `pnpm --filter web build` (with `.env.local` present — spec-044 guard) + `pnpm --filter desktop build` (`--publish never`): exercises the overridden builder chain end-to-end (app-builder-lib 26.18.0 packaging NSIS + portable) before the owner tags, making a tag-push failure unlikely. Publishing stays owner-owned.

### 2.3 Owner runbook (on #286, `needs: owner` label)

1. Push tag `v0.7.0` → `release.yml` builds and publishes the stable GitHub release. Fallback if the tag build fails on the overridden chain: one-line revert of the two overrides (#257's note).
2. Install the published installer (spec-053 checklist: `ie4uinit.exe -show` after install); verify first-run logs, Crashpad dir (local-only), the spec-058 "Check for updates" statuses, and the `masarx://` PKCE sign-in.
3. Confirm alerts #328–#331 flip to fixed on the security tab; glance at `/downloads` (healed by the new release).

## 3. Non-goals

- The squirrel unmet-peer warning itself (pre-existing dormant state; a follow-up could add a `electron-builder-squirrel-windows` override or drop the optional peer — recorded, not specced). The image-size ×2 / esbuild ×1 advisories (separate alerts, outside #286's electron scope). Desktop hardening items (T-5 permCheckHandler, fuses, entitlements — Lane A). No signing/fuse changes; `main` is protected, no direct pushes.

## 4. Verification (done when)

- `node scripts/check-versions.mjs` green (parity intact — no manifest version edits).
- Desktop: lint 0 errors, typecheck clean, `test:coverage` at/above the ratchet (lines 78.2 / branches 73.1 / functions 71.4 / statements 76.3).
- Local NSIS + portable installers build on the overridden chain (web build + desktop build green).
- CI: all required checks + Vercel green; squash merge after `gh pr update-branch`.
