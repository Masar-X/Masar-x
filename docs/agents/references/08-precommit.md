# Pre-commit / pre-merge checklist

Before opening a PR:

- [ ] `pnpm typecheck` passes
- [ ] `pnpm lint` passes (security-guard rules fail the build — see `ai-endpoint-grep` in `ci.yml`)
- [ ] `pnpm test` passes
- [ ] CI will also run: `docs-lint` + `translations` (doc/i18n changes), `deps-audit` (fails on any **critical** advisory in prod deps), and `db-verify` (rebuilds the migration chain + runs the SQL harnesses on `supabase/` changes)
- [ ] **I17 — UI E2E:** If the PR touches web UI (components/pages/styles): Playwright E2E passes for touched flows (`pnpm --filter web test:e2e -- <spec>`), covering desktop/mobile and both `ar`/`en` locales where relevant ([12-e2e-testing.md](./12-e2e-testing.md))
- [ ] **I17 — Visual Before/After:** If the PR makes visual/layout changes: real Before/After Playwright screenshots linked through permanent HTTPS URLs and never committed (the Vercel Preview plus CI artifacts, GitHub `user-attachments`, or a SHA-pinned raw asset on the branch), embedded in a Before/After table in the PR description (per [14-docs-media.md](./14-docs-media.md) & [docs/media/README.md](../../media/README.md))
- [ ] **I17 — Desktop rebuild/reinstall:** If the PR affects the desktop app (`apps/desktop/**` or desktop-gated web chrome): verified via `window.masarxDesktop` stub AND local desktop app rebuilt/reinstalled (or explicitly confirm with the owner before overwriting their installed app while on an unmerged branch)
- [ ] No hardcoded Arabic strings added (grep `apps/web/src --include='*.tsx' --include='*.ts'` for non-comment lines containing Arabic chars)
- [ ] No new deps without updating root `pnpm-lock.yaml` via `pnpm install`
- [ ] If the task hits a §10 trigger: a spec exists in a numbered `specs/` dir (separators vary, e.g. `038-subject-anchoring`) and was approved by the user **before** code changes
- [ ] If you touched `supabase/`: new migration is timestamped `YYYYMMDDHHMMSS_name.sql` in `supabase/migrations/` (legacy sequential `NNN_` chain archived at `supabase/migrations-archive/numbered-chain-001-019/`)
- [ ] If you touched `ThemeScript.tsx`: re-read [01-gotchas.md](./01-gotchas.md) §19 before any change
- [ ] PR visual evidence is linked, not committed: Vercel Preview + CI artifacts + permanent HTTPS URLs — no new screenshots under `docs/media/` ([14-docs-media.md](./14-docs-media.md) §PR visual evidence)

**Back to:** [references index](./README.md)
