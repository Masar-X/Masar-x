# Spec 063: WS7 web re-render hygiene (perf-audit umbrella #288)

> Status: owner-directed (backlog order 2026-11-29: #288 → #286 → #277). Refs #288.
> Numbering: derived from disk — `specs/` ends at `062-ws5-db-batch`; next free number = 063.
> Baseline: audit dated 2026-11-02 (findings 03-rendering); every item re-verified against `main` before implementation (2026-11-29).

## 1. Context & problem statement

WS7's audit items with their re-verified state:

1. **RENDER-1 (AuthContext unmemoized value + auth-event churn)** — superseded: spec-034 Track D landed both halves (`AuthContext.tsx:381-391` the `useMemo`'d value; `:175-186` the TOKEN_REFRESHED same-user skip). Ticked on #288, not re-specced.
2. **RENDER-2 (quiz grid memoization)** — superseded: landed via Wave-1C (spec 036 Track D, PR #186). Already ticked on #288.
3. **RENDER-3 (PlatformSettings loading flip)** — live: `fetchSettings` called `setLoading(true)` at the top of EVERY fetch, so the memoized context value mutated twice per fetch and every cache-hit refetch re-rendered all `useSubjects` consumers (`useEffectiveSemester` embeds the settings context). The value's deps include `loading`.
4. **RENDER-6 (admin memo() defeated by inline lambdas)** — live: the `memo()` tab wrappers (spec-060's `memo(dynamic(...))`) could never bail because the page passed inline arrows (`onNavigate`, `onAddNew` ×2, `onRefresh`, `onSelectTab`, `onAddNews`, 3 modal `onClose`s) and plain per-render functions (`handleCreateCourse` … `handleSaveSubject`). Deeper: the hooks themselves exposed per-render handler closures — `useNews`/`useSubjects` returned inline arrow passthroughs, `useQuizzes`' `deleteQuiz`/`updateStatus` were plain closures, and `useAppeals`' `useCallback`s depended on the `useMutation` RESULT object (a fresh identity per render), so even their "memoized" handlers churned.

## 2. Architecture & design

### 2.1 RENDER-3 — cache-first boot + silent refresh

- `PlatformSettingsInternalProvider` reads `queryCache.get(cacheKeys.settings())` synchronously in the `useState` initializers: a warm cache boots with `loading=false` and the cached semester (one render, no flip); a cold boot keeps today's spinner semantics (loading true → settles false after the first fetch).
- `fetchSettings` surfaces a cache hit WITHOUT touching `loading` (and `setSettings` receives the same reference → React bails) — a cache-hit refetch no longer mutates the memoized value. Only genuine cache-miss fetches show the spinner. `skipCache=true` (admin save) keeps the explicit flip.

### 2.2 RENDER-6 — stable handler identities end to end

- `admin-dashboard/page.tsx`: every handler passed to a memoized tab/modal becomes `useCallback` (7 existing plain handlers + the 6 inline lambdas). Where a hook object is per-render, the live handler sits behind a post-render-updated `useRef` (`newsHookRef`/`subjectsHookRef`) — identity stable, value always current.
- Hook side (the audit's "stable hook objects" assumption was false):
  - `useNews`/`useSubjects`: the inline-closure returns (`fetchNews`/`fetchSubjects`, `addNews`, `toggleNewsStatus`, `deleteNews`, `updateSubjectVisibility`, `updateSubject`, `createSubject`, `deleteSubject`) become `useCallback`s with the live `mutateAsync` behind refs.
  - `useQuizzes`: `deleteQuiz`/`updateStatus` become `useCallback` (`[t, tCommon]` / `[fetchQuizzes, t]` — next-intl's `t` and the memoized `fetchQuizzes` are stable).
  - `useAppeals`: the three `useCallback`s switch their dep from the `useMutation` result object to the live `mutateAsync` behind a ref (v5's `mutateAsync` identity follows the observer result — the test caught the naive dep swap being insufficient).
- Test-fidelity fix on the way: the shared `next-intl` mock factory now memoizes `t` per namespace (real next-intl does), otherwise every render hands back a fresh `t` and defeats exactly these deps.

### 2.3 Tests

- `platform-settings-silent-refresh.test.tsx`: warm-cache boot renders ONCE with `loading=false` + cached value; a cache-hit refetch adds ZERO renders; cold boot keeps spinner → settle (2 renders).
- `admin-handler-stability.test.tsx`: renderHook + rerender asserts `useNews`/`useQuizzes`/`useAppeals` handler identities survive re-renders (the useAppeals mutation-object-dep regression this pins).

## 3. Non-goals

- RENDER-1/RENDER-2 (superseded — recorded on #288). RENDER-4/5/7/8 (not in the wave's item list — ThemeContext/NotificationProvider hygiene and the profile/subjects page splits are follow-up candidates). No admin-layout changes (spec 061). No WS2/WS5 items.

## 4. Verification (done when)

- New tests green (5 new: 2 silent-refresh + 3 handler-stability); full web vitest 118 files / 1303 green; tsc clean; eslint 0 errors with the warning count back at the 36 baseline (the ref pattern removed every new warning; the remaining ones are pre-existing).
- Full e2e 69 passed / 1 skipped.
- CI: all required checks + Vercel green; squash merge after `gh pr update-branch`.
