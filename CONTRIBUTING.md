# Contributing to Masar X

Thanks for contributing. This document covers the workflows specific to this monorepo: how code is shared across apps, how cross-platform contracts are enforced, and what CI expects before merge.

## Table of contents

- [Development setup](#development-setup)
- [Repository conventions](#repository-conventions)
- [Cross-platform contracts](#cross-platform-contracts)
- [Adding a new shared package](#adding-a-new-shared-package)
- [Adding a new user story](#adding-a-new-user-story)
- [Before you open a PR](#before-you-open-a-pr)
- [Branch names, previews, and merging](#branch-names-previews-and-merging)
- [CI gates](#ci-gates)
- [Credit & recognition](#credit--recognition)
- [Licensing](#licensing)

## Development setup

Follow [Getting started](./README.md#getting-started) in the main README for prerequisites, installation, and environment variables.

Quick check that your environment is healthy:

```bash
pnpm typecheck
pnpm lint
pnpm test
```

For questions and discussion that don't fit an issue — design choices, PR coordination, general help — join the community Discord server; the invite link lives in [`community/README.md`](./community/README.md).

## Repository conventions

- **pnpm workspaces only.** Apps live in `apps/`, shared code in `packages/`. Dependencies between them use the `workspace:*` protocol — never publish or install these from a registry.
- **Shared code goes in `packages/shared/`.** Do not import Supabase, AI provider SDKs, or i18n messages directly in an app when an equivalent export exists in the shared package.
- **Design specs live in `specs/NNN-short-name/`** (SpecKit format). Non-trivial features get a spec before implementation.
- **Secrets never enter git.** `.env.local` is gitignored; CI runs gitleaks on both source and built artifacts.

## Releases and installers

Built installers — NSIS setup `.exe`, portable `.exe`, `latest.yml`, and blockmaps — are automatically published by the release pipeline (desktop only; mobile `.apk` builds are owner-operated via EAS per `docs/SETUP.md`) as [GitHub Releases](https://github.com/Masar-X/Masar-x/releases) on this same repository.

- Users get installer download links from the [Download section](./README.md#download) of the README.
- (`fotedev/masarx-releases`, the separate artifacts repo used while this repo was private, is archived read-only and no longer receives releases.)
- Release version bumps and pipeline triggers are maintainer tasks; see the changelog in [`CHANGELOG.md`](./CHANGELOG.md) for what shipped when.

## Cross-platform contracts

The three apps agree to four internal contracts when sharing code through `packages/shared/`. Each is documented in [`specs/004-multi-platform-expansion/contracts/`](./specs/004-multi-platform-expansion/contracts/):

| Contract | Guarantees |
| ---------- | ------------ |
| [`supabase-client.md`](./specs/004-multi-platform-expansion/contracts/supabase-client.md) | How each runtime gets a Supabase client and what each client may do; the service-role key never reaches a client context |
| [`i18n-messages.md`](./specs/004-multi-platform-expansion/contracts/i18n-messages.md) | How translation messages are shared; the process for adding or renaming keys |
| [`ai-boundary.md`](./specs/004-multi-platform-expansion/contracts/ai-boundary.md) | The AI provider key stays server-side; what clients may and may not do |
| [`README.md`](./specs/004-multi-platform-expansion/contracts/README.md) | Why these are contracts, not helpers, and how to change one |

These are **security boundaries as well as code-sharing conveniences**. A change to any contract is a breaking change to all three apps — see the [contract change checklist](./specs/004-multi-platform-expansion/contracts/README.md#reviewing-changes-to-a-contract).

### Mechanical enforcement

CI enforces the contracts so they cannot be bypassed in review:

| Check | What it does | Severity | Where |
| ------- | -------------- | ---------- | ------- |
| gitleaks (source) | Scans the working tree and push hook for secrets | required | `.gitleaks.toml` |
| ESLint restricted imports | Blocks `openai` / `@anthropic-ai/sdk` outside the Edge Function and shared package | error | `apps/web/eslint.config.mjs` |
| AI endpoint grep | Greps for AI provider endpoint strings outside the Edge Function and test fixtures | required | `.github/scripts/check-ai-provider-endpoints.sh` |
| gitleaks (artifacts) | Scans the post-`next build` tree | required | `.github/workflows/ci.yml` (`gitleaks-artifacts` job) |

Code review is the human layer on top of these checks — the two are not interchangeable.

## Adding a new shared package

The workspace auto-discovers anything under `packages/`. To add one (e.g. `packages/analytics/`):

1. Create the directory with a `package.json` whose `name` is the unscoped name (e.g. `masarx-analytics`), `type: "module"`, and `main`/`types`/`exports` pointing at `./src/index.ts`.
2. Add a `tsconfig.json` — the one in [`packages/shared/tsconfig.json`](./packages/shared/tsconfig.json) is a good template.
3. No workspace registration needed: `pnpm-workspace.yaml` already covers `apps/*` and `packages/*`.
4. From an app, depend on it via `"masarx-analytics": "workspace:*"`. Add a `paths` entry in the app's `tsconfig.json` if you import source directly (see the existing `masarx-shared/*` mapping in `apps/web/tsconfig.json`).
5. If the package crosses a runtime boundary, document its security contract under `specs/<active-spec>/contracts/` **before** it gains consumers — contracts belong in spec docs, not in package READMEs.

## Adding a new user story

1. Add a new spec under `specs/NNN-short-name/`, following the SpecKit template used by existing specs.
2. Identify any new cross-platform code that belongs in `packages/shared/` and write its contract first, mirroring the existing four contracts.
3. Implement the story in the relevant app(s), consuming the shared package. Direct imports of `@supabase/supabase-js`, `openai`, or `@anthropic-ai/sdk` outside their allowed contexts are blocked by ESLint.
4. Update the [Project status](./README.md#project-status) table in the README if the change affects platform availability.

## Before you open a PR

Open your PR against `main` using the [PR template](./.github/PULL_REQUEST_TEMPLATE.md), then confirm:

- `pnpm typecheck`, `pnpm lint`, and `pnpm test` pass locally.
- New env vars are documented in `.env.example` (with scope comments) — never committed as real values.
- Any change touching `packages/shared/` states whether it alters a cross-platform contract.
- Spec-affecting changes update the relevant files under `specs/`.

## Branch names, previews, and merging

Two Vercel projects build the same web app from this repository, so a
preview deployment is created per project, not per pull request. Preview
deployments are therefore opt-in by branch name:

- `ui/<topic>` — UI/UX changes that need visual review on a hosted preview.
- `preview/<topic>` — changes that need a hosted runtime to verify, such as
  CSP or proxy headers, auth redirects, tenant branding or environment, or
  PWA behaviour.
- Every other branch (`fix/*`, `feat/*`, `docs/*`, `tests/*`, `chore/*`,
  dependency updates) gets no preview. CI runs the production build and
  the test suites on every pull request, plus e2e and visual evidence on
  branches from this repository (those two are skipped for fork pull
  requests).

Production deployment is manual and batched: merging to `main` does not
deploy by itself. Maintainers batch merges and deploy once per tenant,
Masar X first, then MASNU-X.

Update a branch by rebasing onto `main` only before its first push. Once a
branch is pushed, merge `main` into it instead of rebasing, so pushed
history is never rewritten. Pull requests are squash-merged by default;
rebase-and-merge is reserved for clean, independent commits worth
preserving. History on `main` stays linear.

## CI gates

CI (`.github/workflows/ci.yml`) runs the following 14 jobs on every PR against `main` — they are the merge gate:

| Job | What it checks |
| ------- | ----------------- |
| `ESLint` | Web ESLint, including the AI-boundary restricted-imports rules |
| `next-build` | Web production build with placeholder environment variables |
| `workspaces` | Workspace linking, react/react-dom version parity, cross-workspace typecheck |
| `ai-endpoint-grep` | No AI provider endpoint strings outside the Edge Function and test fixtures |
| `gitleaks-artifacts` | Secret scan of the post-`next build` tree |
| `docs-lint` | markdownlint and internal-link resolution for the first-party docs |
| `translations` | Single translation source under `packages/shared/src/messages/` |
| `test` | Workspace test suites (`pnpm -r test`) |
| `mobile` | Mobile ESLint plus an `expo export` bundle proof |
| `e2e` | Playwright study-flow smoke against a local production server |
| `deno-check` | Type check and offline unit tests for the Supabase Edge Functions |
| `workflow-lint` | actionlint validation of every file in `.github/workflows/` |
| `deps-audit` | Production-dependency audit — fails on critical/high advisories not on the accepted-GHSA list |
| `fallow-audit` | Dead-code health report (report-only, non-gating) |

## Credit & recognition

Your name stays on your work. This is policy, not goodwill:

- **A merged pull request keeps its author.** The squash-merge commit preserves the author identity of the PR, and the PR reference in the merge commit title links back to your PR on your profile.
- **A superseded fork PR is never closed silently.** Fork pull requests from read-level collaborators cannot run this repository's required CI gates (the e2e job needs repository Variables, and the Vercel deployment check needs team authorization). If the maintainers land your change upstream instead of merging the PR directly, the upstream commit carries a `Co-authored-by:` trailer with your stated email and your contribution is recorded in [CONTRIBUTORS.md](./CONTRIBUTORS.md), attributed to your original PR.
- **`CONTRIBUTORS.md` is the public record.** Everyone whose code has landed — directly merged or superseded upstream — is listed there with the PRs that carry their work, plus a per-email handle file under [`contributors/emails/`](./contributors/emails/) (one file named for each email your landed commits use, containing your GitHub handle).
- **Contributor access stays read-only (owner decision 2026-11-28, #371) — pull requests come from forks.** Because fork runs cannot receive the repository Variables the e2e gate needs, and the Vercel deployment check requires team authorization, a maintainer lands external changes by pulling the fork branch into an internal repository branch where all required checks run, and merges that internal PR. Your fork PR itself stays open for review and is credited exactly as above when the change lands. PRs opened from branches inside this repository (maintainers) run every gate directly and merge under their own authorship.
- (For GitHub's contribution graph to credit a co-authored commit, the email in the trailer must be added to your GitHub account under *Settings → Emails*; the `username@users.noreply.github.com` form works without that.)

## Licensing

- **Code you contribute is licensed under the GNU AGPL-3.0 by submission.** By opening a PR you agree that your contribution is licensed to this project and its users under the terms of [LICENSE](./LICENSE) and [NOTICE.md](./NOTICE.md).
- **Educational content and the brand are out of scope.** Per [NOTICE.md](./NOTICE.md), exam/question data, course/subject seeds, the materials catalog, and Masar X brand assets are excluded from the AGPL grant. Do not contribute exam or question content unless it is yours to contribute, and never include third-party copyrighted material (PDFs, sheets, screenshots) in any commit.
- **Third-party dependencies keep their own licenses.** Check a dependency's license before adding it; GPL-family and AGPL-compatible licenses are preferred, and anything that conflicts with AGPL-3.0 needs an owner decision first.
