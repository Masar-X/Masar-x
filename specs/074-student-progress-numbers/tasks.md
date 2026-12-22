# Spec 074 — tasks

Checklist for the implementation carried on `feat/500-student-progress-numbers` (#500). Every commit runs `pnpm --filter web typecheck`, `pnpm --filter web lint` and the touched-scope tests before the next one.

## 0. Owner defaults (approved via the #500 brief)

- [x] Subjects coverage default: distinct attempted subjects vs the level+semester catalog (spec §7.1, amendable). Amended by #516: only catalog subjects count in the numerator, out-of-term subjects show as a separate hint.
- [x] Week-bucket default: rolling 7-day buckets ending now (spec §7.2, amendable).
- [x] Material units default: briefed items÷lectures ratio with both counts visible (spec §7.3, amendable).

## 1. Shared helpers

- [ ] `packages/shared/src/progress/index.ts`: `summarizeAttempts`, `distinctSubjects`, `completionRatio`, `weeklyTrend` (+ types)
- [ ] `"./progress"` exports entry in `packages/shared/package.json`
- [ ] `masarx-shared/progress` alias in `apps/web/vitest.config.ts`

## 2. Hooks + identity guard

- [ ] `apps/web/src/hooks/useMyNumbers.ts` — #421 shape: `["my-numbers", userId]`, 5-min staleTime, `Promise.all` of the two RLS reads, null when signed out, throw on errors
- [ ] `apps/web/src/hooks/useSubjectLectureCounts.ts` — one `.in()` read, enabled with non-empty names
- [ ] AuthContext identity-switch block: `removeQueries(["my-numbers"])`

## 3. Section + page slot

- [ ] `apps/web/src/components/profile/MyNumbersSection.tsx` — ActivityLogSection tile conventions, dark-mode safe, memoized aggregation, em-dash loading/error placeholders, honest empty state
- [ ] `page.tsx` renders it between AcademicPathSection and ExtraAssetsSection

## 4. i18n + changelog

- [ ] `profile.myNumbers` block in ar/en `profile.json` (parity test green)
- [ ] CHANGELOG `[Unreleased]` → Added line

## 5. Tests

- [ ] `packages/shared/src/progress/__tests__/progress.test.ts` (incl. bucket boundaries)
- [ ] `apps/web/src/hooks/__tests__/useMyNumbers.test.tsx` (user-scoped key + identity switch)
- [ ] AuthContext #421 test extended for `["my-numbers", …]`
- [ ] `apps/web/src/components/profile/__tests__/MyNumbersSection.test.tsx` (fixture numbers, empty, loading, error, ar+en)
- [ ] profile `page.test.tsx` slot assertion
- [ ] `apps/web/e2e/profile-my-numbers.spec.ts` (ar+en; anon redirect + the spec-056 seeded-wall contract; the two table mocks documented for the stub unlock)

## 6. Gates + evidence

- [ ] web typecheck / lint (0 errors, ≤ 52 warnings) / full vitest green; shared vitest green
- [ ] e2e spec attempted locally with `apps/web/.env.local` copied in (gitignored, never committed); CI carries it otherwise
- [ ] I17: signed-in visual evidence needs the Vercel preview or CI artifacts (the seeded-session e2e wall blocks local authed screenshots); noted in the PR body

## 7. After merge

- [ ] `docs/spec-ledger.md` 074 row: status flips In flight → Merged (squash SHA + PR) via a docs-only PR, per the house rule
