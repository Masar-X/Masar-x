## Card ID

<!-- `T-XXX` (matching branch `task/T-XXX`) or `N/A`. Use `Refs #<issue>` instead of `Closes` when the card has `owner_action: true`. -->
Closes #<issue> <!-- omit if no tracking issue -->

## Summary

<!-- One or two sentences describing what this PR does and why. -->

## Type of change

- [ ] Bug fix (non-breaking change that fixes an issue)
- [ ] New feature (non-breaking change that adds functionality)
- [ ] Breaking change (fix or feature that would cause existing functionality to not work as expected)
- [ ] Refactor / internal cleanup
- [ ] Documentation only

## What changed

<!-- Bullet list of the notable changes. Link related issues/specs/cards. -->

## Evidence

<!-- Paste the exact commands run and their real output (required for checked acceptance criteria). -->

## Visual Evidence (Before / After)

<!-- Required by I17 for visual/layout/UI PRs: commit real Playwright screenshots (≤500 KB each) under `docs/media/<slug>-before.png` and `<slug>-after.png` and embed them below. Omit or write `N/A (non-UI change)` for non-visual PRs. -->

| Surface | Before | After |
| --- | --- | --- |
| Desktop / Mobile | `N/A` | `N/A` |

## How was this tested?

<!-- Describe the verification you performed. Paste command output where useful. -->

- [ ] `pnpm typecheck`
- [ ] `pnpm lint`
- [ ] `pnpm test`
- [ ] Playwright E2E (`pnpm --filter web test:e2e -- <spec>`) — required for web UI changes (I17)
- [ ] Local desktop app rebuilt/reinstalled (or owner notified) — required for desktop-affecting changes (I17)
- [ ] Manually verified in the running app

## Follow-ups

<!-- List follow-up work or checks not covered by this PR (or `None`). -->

## Owner actions needed

<!-- If the card has `owner_action: true`, link the Issue that carries the `needs: owner` checklist (or `None`). The steps themselves live on that Issue. -->

## Contributor checklist

- [ ] New environment variables are documented in `.env.example` with scope comments; no real secrets committed
- [ ] Changes touching `packages/shared/` state whether a cross-platform contract is affected ([contracts](../specs/004-multi-platform-expansion/contracts/README.md))
- [ ] Spec-affecting changes update the relevant files under `specs/`
