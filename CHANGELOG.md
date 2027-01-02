# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Installers, portable builds, and update manifests for each tagged version are published as [GitHub Releases](https://github.com/Masar-X/Masar-x/releases) on this repository. (Releases ≤ v0.5.x went to the separate public [`fotedev/masarx-releases`](https://github.com/fotedev/masarx-releases/releases) repository, now archived read-only.)

## [Unreleased]

### Added

- Web: optional faculty badge on the docked rail and mobile drawer, rendered only when a faculty preset is active (#408)
- Desktop: Downloads gate in the desktop shell, ZANE bot icon, and a unified settings popover (#409)
- AI: ZANE unified sidebar — the chat-history side menu moved into `SideNav`/`MobileNav` with inline rename/delete, plus the mobile floating logo + draggable avatar (#398)
- Tenants: BIS X tenant registry entry in `tenants/` (#412)
- Web: "My numbers" progress section on the profile page (#500)
- DB: `student_subject_overrides` — one row per student, subject and term for a subject added outside the cohort catalog (tagged summer, elective or retake) or a cohort subject hidden for that term only (#528)
- Web: one derived definition of a student's effective subject list — `student_effective_subjects()` (cohort defaults + term adds - term hides) now feeds the home feed and the profile "My numbers" subjects tile (#529)
- Web: subjects page gains this term's overrides — add a catalog subject tagged summer, elective or retake, hide a default subject for the term with a way back, and every state stated in both locales (#530)
- DB & Web: schema migration tracking (`public.schema_migrations` + `service_role`-only `get_latest_applied_migration()` RPC) and `/api/health/db` drift reporting (`migrations.inSync`, `status: "degraded"` on mismatch) with `scripts/check-migration-sync.mjs` (#554)

### Changed

- Branding: the `masnu-x` faculty preset replaces the `fcai-asnu` placeholder — MASNU-X / ماسنو اكس naming across `faculty.json`, the shared preset ids, and the ai-chat edge allowlist (#406, issue #348)
- Performance: `ChatMessageItem` markdown components hoisted to module scope (#434)

### Removed

- Web: the `/materials` Drive library page (spec 033) — route, components, static manifest, `Drive*` schemas, nav/footer entries and its `materials` i18n namespace; `/materials` now permanently redirects to `/subjects` (spec 070)

### Fixed

- Desktop: professional ARP (Add/Remove Programs) display name and description tagline (#416)
- Security: URL-scheme allowlist, server-side AI model allowlist, TRW redeem rate limit, edge error sanitization, mobile sign-out cleanup (#432)
- Desktop: failed update checks no longer consume the updater's rate-limit window (#433)
- Accessibility: quiz option selection exposed to assistive tech with a non-color selected cue (#435)
- Web: notification list and unread badge deduplicated across optimistic and Realtime inserts — user-created notifications no longer double-count (#474)
- Web: a failed lecture-count read no longer blanks every number in the profile "My numbers" section — it dashes only the material tile, whose completed count stays visible (#518)
- Web: plural forms for every count string in the profile "My numbers" section (English one/other, Arabic zero/one/two/few/many/other) and a dash fallback for empty trend weeks (#517)
- Web: the profile "My numbers" subjects tile now measures this term's coverage — only catalog subjects count in the numerator and out-of-term subjects show as a separate hint (#516)
- Web: the profile "My numbers" subjects tile distinguishes a failed subjects catalog read (dash, no term hints) from a student with no declared level or semester (stated hint), without changing the term-scoped count for a working catalog (#531)

## [0.7.0] - 2026-11-29

### Added

- Web: `/materials` exam library — 17 real exams with 242 verified questions seeded to production from a static manifest (#179), plus 13 approved Drive materials published (#191)
- Web: `/schedules` weekly cohort timetables (years 1–4) and `/subjects` level tabs (#180)
- Subject anchoring: `subject_id` FK columns with name-normalized backfill and sync triggers across subject lectures, summaries, and quizzes (#189)
- Mobile: news screen and announcements channel (spec 020 C2)
- Mobile: summary detail with reviews (spec 020 C4)
- Tenants: multi-tenant registry with the `masnu-x` template (#394)
- Community: Discord community server docs + GitHub `SUPPORT.md` (#392, #397)

### Changed

- Tailwind upgraded v3 → v4 (4.3.3), cutting compiled CSS by ~37% (#65)
- Quiz grading is now server-authoritative: the `finish_quiz_attempt` RPC re-grades attempts with a `quiz_attempts` score-guard trigger (#161)
- Database migrations consolidated into a timestamped baseline chain; the legacy numbered chain (001–019) is archived under `supabase/migrations-archive/` (#164)
- Performance: P0 fixes (#175, #176) and the three optimization waves — Wave 1A (#177), Wave 1B news seed, lecture scoping, and client auth dedupe (#178), Wave 1C chat interaction and quizzes render (#186) — plus the WS1/WS2/WS5/WS7 waves of the 2026-11-02 audit (#368, #399–#401)
- Quiz content fixes: pre-wrapped code options, pending badge, OOP approval flow (#185)
- Content-table audit added `updated_at` timestamps and audit coverage (#187)
- License: MIT → AGPL-3.0 for code; educational content and brand assets are All Rights Reserved via `NOTICE.md` (#192)
- Desktop: Electron upgraded 44.4.5 → 44.9.1 (exact pin) — clears four advisories: cross-origin `pointerLock` permission misattribution (GHSA-x562-297c-g43g) and the compromised eMudhra intermediate-certificate mitigation (GHSA-jr5w-w6x2-84p9) (#404)
- Desktop: first tagged stable release since v0.5.9 — `/releases/latest` and the `/downloads` page serve real 0.7.0 builds again (the 0.6.1 release prepared in #229 was never tagged) (#404)
- Mobile: dark mode support across all screens (spec 020 C3)
- Mobile: Expo SDK upgraded 51 to 53 (React Native 0.79.6, react 19.0.0) (#395)
- Schedules: `/schedules` timetables swapped to the owner's 2026-27 edition (#390)

### Removed

- Real-exam seed SQL migrations withdrawn from the repository history (copyright withdrawal — spec 043); production quiz data unchanged

## [0.6.1] - 2026-11-17

### Added

- Desktop: local-only Crashpad crash-dump collection and `electron-log` file logging (#98)
- Mobile: subject detail with lecture content, signup and forgot password, academic path with filtered subjects, local AI chat history, quiz timer and attempts review (2026-09-25, spec 019)

### Changed

- Desktop: electron-builder upgraded 25 → 26 and the release publish path validated with a `0.6.0-test.1` pre-release (#158, #225); tag builds now publish on the stable GitHub channel so `/releases/latest` links surface real builds (#229)

### Fixed

- Desktop: rebuilt the broken v0.6.0 installer with the public Supabase env vars present — production builds refuse to start without them (spec 044 build-time guard) (#229)

## [0.6.0] - 2026-09-23

### Added

- Web `/downloads` page with platform-aware download links and a smart desktop-app banner
- Download URLs resolved dynamically from the GitHub Releases API instead of hardcoded asset paths
- Desktop: Google sign-in inside the shell via the `masarx://` PKCE deep link — consent completes in the system browser and the OS hands the session back to the app (requires `masarx://auth/callback` in the Supabase redirect allow-list; email/password unaffected)
- Desktop: `masarx://` URL protocol registered by the NSIS installer (HKCU) and at app startup

### Changed

- Desktop: Electron upgraded 32.2.0 → 44.4.5 (exact pin). Electron 32 was EOL since 2025-03; with the native modules gone there is no ABI-pairing risk, and the renderer picks up a supported Chromium
- Desktop: removed the dead `better-sqlite3` native dependency and the unused `masarx-shared` workspace dependency (leftovers of the deleted LocalReadCache/auth subsystems) — smaller installers, no ABI machinery in the release pipeline
- Release pipeline consolidated back into this (now public) repository: `.github/workflows/release.yml` builds and publishes desktop installers directly with the built-in `GITHUB_TOKEN`; the `fotedev/masarx-releases` split, `GH_RELEASES_TOKEN` PAT, and tag-mirror step are retired
- Release builds moved to a public GitHub Actions runner in `fotedev/masarx-releases`; the source-side release workflow is disabled

### Fixed

- Removed temporary diagnostic patches left over from the auth-sync investigation
- Desktop: smoke suite no longer misses the Electron launcher under the hoisted node-linker (the G5.2 environmental failure) — the full suite including the 4 real smoke tests runs locally
- Desktop: study workspace collapses the assistant panel (then the lecture list) when the window narrows, so the reader stays usable at the 800px minimum width

## [0.5.9] - 2026-09-12

### Added

- Desktop study workspace (spec 005): three-column lecture-list / reader / assistant layout, custom frameless titlebar with working window controls and the web chrome (header, footer, download/PWA banners) suppressed inside the shell

### Changed

- Desktop shell hardening: removed the unreachable local auth/cache subsystems (encrypted session storage + SQLite read cache, −998 lines) — the app is online-only by design

## [0.5.8] - 2026-08-25

### Changed

- Desktop installers are now published to the public `fotedev/masarx-releases` repository, enabling anonymous downloads and auto-updates
- Release tags are mirrored to `masarx-releases` before publishing so releases attach correctly
- Updater channel renamed so the feed produces `latest.yml`

### Fixed

- Duplicate release creation caused by both stable and prerelease publish entries being configured

## [0.5.7] - 2026-08-24

### Fixed

- Google OAuth sign-in regressions in production (404 on callback, 500 on login) caused by webpack alias and router handling
- Toolchain drift between local, CI, and Vercel environments; pnpm pinned to `9.15.4` everywhere
- Desktop dependency resolution: exact `electron` pin and workspace-level skip of the `better-sqlite3` postinstall

## [0.5.6] - 2026-08-23

### Added

- First Windows desktop release: Electron main process, local auth session, local read cache, auto-update with rollback, and native menu bar
- Automated release pipeline producing NSIS installer and portable `.exe` artifacts

### Changed

- Build switched to `node-linker=hoisted`, reducing installer size by roughly 88 MB

### Fixed

- Transient Next.js server startup errors now retried at Electron window load
- UTF-8 BOM emitted by Supabase SSR cookies breaking undici (`ByteString` errors causing 500 responses)
- Installer packaging issues: 7z extraction, prebuild hook wiring, and dev-mode updater guard
