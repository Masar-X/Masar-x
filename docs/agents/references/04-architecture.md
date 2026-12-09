# Architecture (30-second version)

```text
[Web: Next.js 16]   [Desktop: Electron]   [Mobile: Expo/RN]
            \              |               /
             \             |              /
              →→  packages/shared  ←←
                  ├── messages/{ar,en}/  (translation JSON)
                  ├── i18n/              (t() runtime — mobile)
                  ├── format/            (locale-aware date formatting)
                  ├── ai/                (Puter.js client, Zod schemas)
                  ├── supabase/          (client factories)
                  ├── branding/          (faculty presets — faculties.ts)
                  ├── lectures/         (lecture content helpers)
                  ├── quiz/              (quiz types/schemas)
                  ├── schedules/        (timetable parser + static JSON data)
                  └── types/             (DB types + Zod)
                          ↓
                    Supabase
                  (Postgres + RLS, Auth, Storage, Edge Functions)
```

- **Web is source of truth** for product behavior; desktop + mobile are feature-parity ports.
- **AI**: client-side via Puter.js SDK (preferred, no server key leak). Server-side `/api/ai/chat` is the fallback path: a real streaming LLM via the Vercel AI Gateway (`streamText`, gated on `AI_GATEWAY_API_KEY`, server-side model allowlist per #432) used when Puter is unavailable (see `apps/web/src/app/api/ai/chat/route.ts`).
- **Storage**: Cloudinary (PDFs + images).
- **Content**: exam bank seeded to prod and served on `/quizzes`; `/schedules` weekly cohort timetables (static JSON). The `/materials` Drive library was removed in spec 069.
- **Data model**: `subject_id uuid` + FK anchors subject_lectures / subject_summaries / quizzes to subjects (`sync_subject_id()` triggers — migration `20261107030416_subject_anchoring.sql`).
- **Metrics + rate limiting**: Upstash Redis via plain REST, fail-open — metrics in `apps/web/src/lib/metrics.ts`, rate limiting in `apps/web/src/lib/rate-limit.ts`, admin view at `/api/admin/metrics`.
- **Releases**: web → Vercel. Desktop + mobile → GitHub Releases on this same (public) repo via `.github/workflows/release.yml`. See [02-release-pipeline.md](./02-release-pipeline.md).

**Back to:** [references index](./README.md)
