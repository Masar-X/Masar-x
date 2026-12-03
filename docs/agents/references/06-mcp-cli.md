# MCP and CLI quick map

| Tool | Use for | Notes |
|---|---|---|
| `vercel` CLI / MCP | deploys, env, logs, marketplace | Prefer MCP for tool-call style; CLI for scripts/CI |
| `gh` CLI / MCP | PRs, issues, repo ops, GitHub API | PAT auth on the local side |
| `supabase` CLI / MCP | schema migrations, edge fns, ad-hoc SQL | CLI locked to project ref `jcufigozkhxazjbwhjjm`; for MCP use `supabase-masarx` — a second `supabase` MCP also exists and points at a different project ref |
| `cloudflare-api` MCP | entire CF API via Code Mode (~1k tokens) | **NOT loaded in MiniMax Code** — see [01-gotchas.md](./01-gotchas.md) §13 |

Confirm what is actually loaded by parsing `C:\Users\FOTE\.minimax\mcp\mcp.json` directly (verified 2026-12-03: 28 servers configured, 17 enabled) — the earlier `mavis mcp list` instruction is retired (`mavis` no longer resolves on this machine); `cloudflare-api` etc. remain `enabled: false` in MiniMax Code.

**Back to:** [references index](./README.md)
