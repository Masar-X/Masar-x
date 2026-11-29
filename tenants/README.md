# Tenants registry

One directory per university/tenant deployment — the single home for tenant identity, infrastructure references, and tenant-owned data. Adding a second tenant is copying `masnu-x/` and filling its files; no platform code changes.

## Layout (per tenant)

```text
tenants/<slug>/
├── tenant.config.json   # identity + infrastructure references (see the schema below)
├── assets/
│   ├── official/        # the university/faculty's ORIGINAL logo — reference only
│   │                    # (this folder is intentionally kept out of git: see below)
│   └── brand/           # the deployed platform brand (logo, derived icons)
└── data/                # tenant-owned datasets (timetable source files, seeds)
```

## `tenant.config.json` schema

| Field | Meaning |
|---|---|
| `slug` | The `NEXT_PUBLIC_FACULTY` preset id (`packages/shared/src/branding/faculties.ts`) |
| `displayName` | `{ "ar": …, "en": … }` marketing display name |
| `brand` | `{ "nameLatin": …, "nameArabic": … }` — the values the `faculty` namespace's `promptPlatformName` will carry |
| `supabase` | `{ "ref", "url", "mcpServer" }` — the tenant's own backend (doc 07: one Supabase project per university) |
| `vercel` | `{ "project", "siteUrl" }` — the tenant deployment (doc 10); `null` until provisioned |
| `officialUniversity` | `{ "name", "websiteUrl", "studentEmailDomain" }` — provenance for the tenant identity; the email domain is the future allowlist gate for student-email verification. Kept truthful-or-null: never guess. |
| `dataSources` | Where the tenant's datasets came from (sheet links, extraction tool, dates) |

## Rules

- **`assets/official/` is not committed.** The original university mark is third-party trademarked material and this repository is public (AGPL + brand ARR carve-out covers OUR brand, not theirs). The master lives in the owner's local planning area (`sandbox/masarx-masnu-plan/assets/`); `assets/official/POINTER.md` records where it is. When a deployment needs the official mark for provenance documents, it is supplied out-of-band.
- **`assets/brand/` is ours.** The platform's tenant branding derives from the owner-made master here (doc 01's `generate-icons.mjs` flow).
- **Truthful-or-null.** Any value not confirmed by the owner stays `null` with a checklist item — never guessed.
- The code-level preset (faculty.json strings, edge map, `FACULTY_PRESET_IDS`) still lands through the doc-02 spec step; this registry documents the decision, it does not replace the code preset.
