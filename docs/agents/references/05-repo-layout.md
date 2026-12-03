# Repository layout (thin root)

```text
masarx_next/
├── apps/                # web (Next.js — /materials, /schedules; static assets at apps/web/public/), desktop (Electron), mobile (Expo)
├── packages/shared/     # cross-platform code + i18n messages + Zod
├── supabase/            # migrations, edge functions, tests, legacy chain archive (migrations-archive/)
├── tenants/              # per-faculty tenant configs (<slug>/tenant.config.json, schema in tenants/README.md)
├── community/            # Discord community docs (invite link + server guide)
├── contributors/          # contributor recognition assets
├── specs/               # SpecKit spec directories (NNN_ numbering derived from disk, see [10-spec-first.md](./10-spec-first.md))
├── docs/                # setup, product context, design, handoffs
├── scripts/             # utility scripts
├── .agents/             # machine-local agent files + skills (owner primary checkout only; gitignored, never committed)
├── .github/             # CI workflows
├── .windsurf/           # Windsurf workflows (tracked); .vscode/ .cursor/ .opencode/ are machine-local, untracked
