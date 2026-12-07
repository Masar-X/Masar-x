/**
 * llms.txt (spec 069) — served at `/llms.txt`.
 *
 * Previously a static `apps/web/public/llms.txt`. Converted to a server route
 * so the Context7 `## Search` section is BUILT FROM the one shared constant
 * (`CONTEXT7_ASK_ENDPOINT`, `masarx-shared/context7`) instead of duplicating
 * the endpoint URL in a hand-edited file. All pre-existing content is
 * preserved verbatim; `## Search` is inserted near the top, after the title
 * and summary. `text/plain; charset=utf-8`. The proxy matcher already excludes
 * `*.txt`, and no `apps/web/public/llms.txt` remains (no conflict).
 */
import { context7SearchSentence } from "masarx-shared/context7";

// `SITE_URL` is read at build time; nothing here is per-request.
export const dynamic = "force-static";

function buildLlmsTxt(): string {
  const search = `## Search\n\n${context7SearchSentence()}`;

  return `# Masar X

> Masar X — Integrated University Learning Platform (Arabic-first, RTL) built with Next.js + Supabase: organized study materials and lectures, question banks and quizzes, courses, summaries as part of the system, and AI-assisted study tools.
>
> Slogan: "Your university, one path." (AR: «كل جامعتك في مسار واحد»)

${search}

Key notes for LLMs/agents:

- The frontend is a Next.js 14 App Router project (TypeScript + TailwindCSS) under \`src/app\` and shared UI under \`src/components\`.
- The backend is Supabase (Postgres + Auth + Storage + Edge Functions). Client code uses the Supabase JS client; privileged operations are handled via Edge Functions.
- Users may be redirected to academic onboarding (level/semester selection) if missing profile academic data.

## Project docs

- [README](./README.md): Overview, features, tech stack.
- [Setup guide](./SETUP.md): Full local setup, env vars, Supabase migrations, deployment notes.

## Key app routes

- [Home](/): Main landing/dashboard.
- [Subjects](/subjects): Subject list (semester-based).
- [Courses](/courses): Course catalog and enrollment.
- [Quizzes](/quizzes): Quiz browsing and attempts.
- [AI assistant](/ai-assistant): Gemini-powered assistant UI.
- [Academic onboarding](/onboarding/academic): Level/semester selection (shown when required).

## Supabase (backend)

- [Edge functions (source)](/supabase/functions): Deno-based functions (e.g. chat, uploads, password reset). Not all deployments expose these paths publicly; treat as repo paths.
- [DB migrations (source)](/supabase/migrations): SQL migrations defining schema and RLS policies.

## Optional

- [Sitemap](/sitemap.xml): If present, lists indexable pages for crawling.
- [Robots](/robots.txt): Crawling rules if present.
`;
}

export function GET(): Response {
  return new Response(buildLlmsTxt(), {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
