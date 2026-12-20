# Spec 076 — Tool-neutral `Agent/` guidance home (rules + skills)

**Type:** spec first (docs + static guidance files). No app code, no migration, no i18n, no CI change in the implementation PR.
**Branch:** `docs/spec-076-agent-guidance` carries this spec; the implementation gets its own branch (do not reuse).
**Refs:** owner directive 2026-12-20 (Rattle follow-up — "both", two separate specs/PRs; this is spec 1 of 2) · PR #523 (`.windsurf/` untracked, folder archived to `.trash/windsurf-removal-2026-12-20/`) · `docs/tasks/T-019-neutral-repo.md` (tool-neutral direction; `.windsurf/` answered, `AGENTS.md`/`.specify/` still open) · `docs/agents/references/10-spec-first.md` (anatomy) · `docs/BRANDING.md` (I13 — brand terms in any ported prose) · companion spec: the grading-engine contracts + property-based spec (owner-labeled "074" — that number is taken by `074-student-progress-numbers`; it takes the next free number, **077**, when drafted).
**Numbering:** derived from disk per `docs/agents/references/10-spec-first.md` — `specs/` ends at `075-content-reporting` on current `main` (`913abd3e`), so this spec takes **076**; `scripts/check-spec-prefixes.mjs` stays green (`076` unique).

---

## 1. Context & problem statement

The owner's 2026-12-20 decision (Rattle follow-up): adopt the Rattle *philosophy* — machine-checked code correctness — via two separate tracks: (1) a skills/guidance track giving coding agents a committed, tool-neutral home for rules and skills (this spec), and (2) contracts + property-based tests for the quiz-grading engine (companion spec, drafted after this one is approved).

### 1.1 Where guidance lives today (read on `main` `913abd3e`)

| Surface | State | Tracked? |
| --- | --- | --- |
| `AGENTS.md` (root) | the owner's local orchestrator index; removed from the tracked tree by `063d654a` (2026-11-27, #361 — "split spec ledger out of AGENTS.md") and excluded locally via `.git/info/exclude:97` | **No — machine-local** |
| `docs/agents/references/` (00–14 + README routing table) | tracked documentation for agents; the routed "start here" index is `docs/agents/references/README.md` | Yes |
| `.agents/skills/` | machine-local agent skills in Agent-Skills `SKILL.md` format (frontmatter `name`/`description`); gitignored, never committed | No |
| `.windsurf/` | untracked + archived by PR #523; its rules/workflows content survives only in the local `.trash/windsurf-removal-2026-12-20/` archive (those files were never tracked) | No |
| `.windsurfignore` (root) | tracked since `c84e614b` (2026-08-03); a Windsurf-IDE AI-context ignore file. Owner directive 2026-12-20: delete it with the first PR touching this area | Yes — to be removed |

### 1.2 The gap

1. **No committed, tool-neutral guidance home.** Actionable guidance — rules a coding tool loads as context, skills in `SKILL.md` format — has no tracked location: `.agents/skills/` is machine-local, `docs/agents/references/` is prose documentation, and the Windsurf-specific material is frozen in time (Next.js 14.2/React 18, pre-monorepo `src/` roots, and an I13 violation — the archived `rules/masarx-system-prompt.md` says "Summaries Platform", the exact frozen term) and sits archived with a dead tool.
2. **The Rattle-inspired correctness skill has nowhere to land.** The owner approved writing it; it needs the home first.

## 2. Scope & non-goals

### Scope (first version)

- A root `Agent/` folder: `Agent/rules/` + `Agent/skills/<slug>/SKILL.md`, plus an `Agent/README.md` folder contract.
- One new skill: `Agent/skills/code-correctness/SKILL.md` (slug gated, D2).
- Gated (D3): `Agent/rules/project-context.md` — port + modernize the archived windsurf rules file.
- Pointer wiring in tracked docs + a ready-to-paste snippet for the owner-local `AGENTS.md` (D4).
- `.windsurfignore` deleted in the same implementation PR (owner directive), with its live mentions cleaned.

### Non-goals

- No app code, no migrations, no i18n namespaces, no CI workflow edits.
- No move or refactor of `.agents/` (stays machine-local) or of `docs/agents/references/` (stays the documentation home).
- The grading-engine contracts/property-based spec — companion spec 2, drafted after this one is approved (owner sequencing).
- No tool-specific directories return (`.windsurf/` and friends stay dead — T-019 direction).
- `AGENTS.md` stays owner-local: no PR edits it (see §3.4/D4).

## 3. Architecture & design

### 3.1 The folder contract (`Agent/README.md`)

`Agent/` at the repo root — exact case `Agent/` (D1; Linux CI is case-sensitive, so every path cites the capital A). Content in English (the tracked-docs language), tool-neutral (no tool names — T-019 spirit), and self-describing:

```text
Agent/
├── README.md            # folder contract: what belongs here, the SKILL.md format, the refresh protocol
├── rules/               # guidance a coding tool loads as context (one file per topic)
│   └── project-context.md   # (gated D3) the modernized project context
└── skills/
    └── code-correctness/
        └── SKILL.md     # Agent Skills format: YAML frontmatter (name, description) + body
```

The README states: what belongs in `rules/` vs `skills/`; the `SKILL.md` frontmatter minimum (`name`, `description` — the same convention the `.agents/skills/` files already follow); the refresh protocol (a "last verified against main `<sha>`" header line + re-verify on touch, so ported prose cannot silently re-freeze); and that machine-local overrides live in `.agents/` (never committed).

### 3.2 The new skill — `code-correctness` (D2)

`Agent/skills/code-correctness/SKILL.md`: the Rattle philosophy (correctness by construction) adapted to this stack, written as operational rules an agent applies while writing code. Content outline:

- **Validate at every boundary.** Zod schemas in `packages/shared` are the single contract (I2); API inputs/outputs and RPC payloads parse before use.
- **Server-authoritative state changes.** Grading, access and balance decisions live in RLS/RPC, never in client trust — anchor examples: `finish_quiz_attempt` server re-grading + the score-guard trigger (spec 030), answer keys stripped server-side (#202).
- **Numeric domains are contracts.** Scores, percentages and counts carry explicit domain guards (0..max, non-negative, integer) at write time — the exact surface the companion spec 077 pins with property-based tests.
- **Writes are idempotent or guarded.** Redemption/one-shot operations must be safe to replay (the latent `trw_redeem_access_code` multi-use exhaustion bug found in spec 040 is the named case study).
- **Fail closed.** Unknown state → refuse the operation or surface an error, never default-allow.
- **Prefer pure cores.** Grading/normalization logic stays pure and testable; property-based testing (`fast-check`) is the verification tool for math-heavy cores (bridge to spec 077).

### 3.3 (gated D3) The modernized rules file — `Agent/rules/project-context.md`

Port the archived windsurf rules file (PR #523 archive, `rules/masarx-system-prompt.md`, 7.8 KB — the only copy, never tracked) into a tool-neutral, current file. Required modernization passes:

1. **Stack truth:** Next.js 16 App Router + React 19 (the archived file says "Next.js 14.2.x + React 18"), TanStack Query, Supabase (Auth/Postgres/Storage/Edge Functions), the Puter/Gemini AI paths.
2. **Monorepo paths:** `apps/web/src/…`, `packages/shared/src/…`, `supabase/…` (the archived file's `src/app/`, `src/components/`, `supabase/functions/` roots are pre-monorepo and dead).
3. **Brand sweep (I13):** the archived file's "Summaries Platform" and any other frozen terms get the `docs/BRANDING.md`-canonical names.
4. **Re-verified constraints:** the free-plan limits table is re-checked against Supabase's current documented limits before porting (it was written against 2026-era limits).
5. **Refresh-protocol header:** "last verified against main `<sha>`" so the file cannot silently re-freeze.

### 3.4 Pointer wiring

| File | Change |
| --- | --- |
| `docs/agents/references/README.md` | one routing row: committing/updating agent guidance → `../../../Agent/README.md` |
| `docs/agents/references/05-repo-layout.md` | tree row for `Agent/` (tracked, committed) beside the machine-local tool-dirs row |
| `STRUCTURE.md` | tree row for `Agent/` + a "reads from root" table row |
| `AGENTS.md` (owner-local) | **no tracked edit** — the implementation PR body carries a ready-to-paste snippet for the owner's local file (D4): the existing agent-skills bullet gains `Agent/` as the tracked home |

### 3.5 `.windsurfignore` deletion (owner directive)

Delete the tracked root file in the same implementation PR (owner, 2026-12-20: "if the first PR touches the same area, delete `.windsurfignore` with it"). Its two live mentions clean with it: the two "AI tool ignore files" rows in `STRUCTURE.md` (the tree row and the read-from-root table row) narrow to `.cursorignore`, `.zcodeignore`. Nothing else on `main` references the file (grep-verified; the archived windsurf material in `.trash/` is local-only). `.cursorignore`/`.zcodeignore` themselves are untouched.

## 4. Behavior preservation & regression strategy

- Purely additive static content + three doc-row edits + one tracked-file deletion; no runtime path, auth flow, migration or CI job is touched — app behavior is unchanged byte-for-byte.
- The `.windsurfignore` deletion removes no repo behavior: it gated a tool no longer used on this repo (the `.windsurf/` folder itself is archived, PR #523). The other two AI-ignore files stay exactly as they are.
- `scripts/check-spec-prefixes.mjs` pins `076` as used by exactly this spec.
- Sequencing: the implementation PR branches off `main` **after PR #523 merges** — both PRs touch `STRUCTURE.md`/`05-repo-layout.md`, and a stale base would collide with #523's rewrites of those same rows (the ledger-hygiene lesson).

## 5. Test specification

No unit/e2e tests apply (no code). Verification gates for each implementation commit (per `docs/agents/references/08-precommit.md`):

- `node scripts/check-spec-prefixes.mjs` → `specs/ numbering OK` (076 unique).
- `bash .github/scripts/check-doc-links.sh` → `All internal Markdown links resolve.` (covers the five root docs; the new routing links are additionally verified by a direct existence check).
- `node scripts/tasks.mjs lint` → tasks cards untouched, stays green.
- `pnpm -r typecheck` + `pnpm lint` + `pnpm test` → untouched monorepo, green (CI re-proves).
- Frontmatter sanity: `name`/`description` present and non-empty in the new `SKILL.md` (one-off node check, output pasted in the PR).
- Case check: `git ls-files Agent/` shows the exact `Agent/` casing (the Windows disk is case-insensitive; the git index and Linux CI are not).

## 6. Atomic execution plan

1. `docs(agent): Agent/ guidance home with the code-correctness skill` — the `Agent/` tree (README + skill), pointer wiring (§3.4 tracked rows), `.windsurfignore` deletion + its mention cleanup (§3.5). Gates of §5 in the same commit.
2. **Gated on D3 = yes:** `docs(agent): project-context rules ported and modernized` — `Agent/rules/project-context.md` (§3.3) as a separable second commit, so the gated piece cannot block the ungated one.

## 7. Risks

- **Tracked content is published content.** The skill/rules prose carries no secrets and stays neutral (no tool/session vocabulary — T-019 spirit); the brand sweep (I13) is a hard gate on ported prose.
- **Re-freezing.** The ported rules file froze once already (it described 2026-02-era reality until archived in 2026-12). The refresh-protocol header + re-verify-on-touch rule is the mitigation; it is convention, not enforcement — stated honestly in the README.
- **Case drift.** Windows tooling may write `agent/` lowercase; the git-index check in §5 catches it before push.
- **Stale-base collision.** Covered in §4 sequencing (implementation after #523).

## 8. Open owner decisions (implementation does not start before answers — I11)

1. **D1 — Folder name/case.** `Agent/` exactly as directed (capital A). Confirm; a lowercase preference must land before the first commit (Linux CI case-sensitivity).
2. **D2 — Skill slug.** `code-correctness` (proposed) — alternatives: `contracts-first`, `correct-by-construction`.
3. **D3 — Port the archived rules now?** The spec proposes yes (`Agent/rules/project-context.md`, §3.3); saying no ships `Agent/` with `skills/` only and leaves `rules/` for a follow-up.
4. **D4 — `AGENTS.md` snippet handling.** `AGENTS.md` is machine-local (verified: removed from the tree by #361, excluded via `.git/info/exclude:97`), so the pointer lands as a ready-to-paste snippet in the implementation PR body for the owner's local file, while the tracked pointer lives in `docs/agents/references/README.md`. Confirm — or the owner applies the snippet from this spec themselves.

## 9. What this spec could not verify

- No coding tool auto-discovers a root `Agent/` folder by convention — discovery is by the documented pointers (§3.4) only; if a tool gains native discovery, that is a follow-up annotation on this spec's ledger row.
- The free-plan limits table in the archived rules file was not re-verified against Supabase's current docs (D3-dependent; the implementation re-checks when porting).
- No consumer of `.windsurfignore` besides Windsurf itself was assumed; nothing on `main` references the file beyond the two STRUCTURE.md rows (grep-verified).
