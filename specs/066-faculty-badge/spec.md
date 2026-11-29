# Spec 066: optional faculty badge on the nav (#277, spec-052 follow-up)

> Status: owner-directed (backlog; the design question went unanswered → the plan's recommended **logo-row chip** is adopted). Refs #277.
> Numbering: derived from disk — `specs/` ends at `065-masnu-preset`; next free number = 066.
> Baseline: `specs/052-faculty-white-label/spec.md:52` deferral (unblocked by spec-051's SideNav ownership) + issue #277's scope; BRANDING.md §7/§9 govern.

## 1. Context & problem statement

Faculty deployments (NEXT_PUBLIC_FACULTY presets — today `masnu-x`, per spec 065) carry no identity in the navigation: the sub-brand shows only in the footer and the AI prompt. #277 asks for an optional badge in the nav reflecting the active preset — **hidden byte-identically on core** (`resolveFacultyPresetId()` null → nothing rendered, same contract as spec 052's footer swap).

## 2. Architecture & design

- New presentational `FacultyBadge` (`apps/web/src/components/sidenav/FacultyBadge.tsx`), the FooterBrand pattern: strings arrive as props; `facultyName === null` renders **null** (core contract). Preset: a small rounded chip (`text-[10px] font-bold`, brand-blue tint, border) with the preset's `displayName` — no icon (presets carry no icon field; §7's marks stay untouched).
- **Docked rail (lg+, SideNav)**: when expanded AND a preset is active, the logo header row renders the chip beside the lockup; collapsed (64px rail) and core render exactly today's markup (the badge is hidden — the logo carries the brand identity).
- **Floating <lg (MobileNav drawer)**: when a preset is active, the drawer header's brand block gains the chip under the platform subtitle; core unchanged.
- `AppNav` resolves the name once (the Footer pattern: `resolveFacultyPresetIdFromEnv()` + `tFaculty(`${id}.displayName`)`) and passes it down; no new i18n keys (the `faculty` namespace already carries `displayName` per locale).
- Non-goal by design: a badge on the collapsed rail (the 64px rail cannot fit text without layout churn; documented interpretation of the "docked vs floating" scope).

## 3. Non-goals

- Icon/logo variants (no icon field on presets; BRANDING §7 untouched). Bis/future preset visual work. Any sidenav layout change beyond the conditional chip.

## 4. Verification (done when)

- New `FacultyBadge` tests: core → renders null; preset → renders the name.
- `AppNav.test.tsx` probes: `sideNavProps.facultyName` / `mobileProps.facultyName` null on core; non-null with `NEXT_PUBLIC_FACULTY=masnu-x` stubbed.
- Web vitest green; tsc/eslint clean; a local `NEXT_PUBLIC_FACULTY=masnu-x` build probe shows the badge in the rendered shell (visual evidence into the PR).
- CI green + squash merge after `gh pr update-branch` (subject to the ruleset blocker recorded on #407).
