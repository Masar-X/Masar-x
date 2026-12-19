# Pilot runbook and survey draft (#455)

Runbook for the cohort pilot (#455): where the instrumentation stands, what the #456 capture records, the survey draft, the run steps, the read-out queries and the re-dating proposal. The pilot has not been run; the survey send, the calendar dates and the number reads are owner actions.

## Status as of 2026-12-19

- The instrumentation is live end to end: the capture code (#456) is deployed, and the `pilot_events` table and the `pilot_funnel()` function exist on both Supabase projects — CORE `jcufigozkhxazjbwhjjm` and the MASNU-X tenant `rmrzedtoghygshfhxqfp` (verified 2026-12-19).
- The 15 December 2026 window passed without a run: the survey was never sent and no draft existed, so no pilot numbers exist and the pass/fail question is unanswered. Pass means 50 registered and at least 30% of them solving at least one exam within their first week; either number falling short means demand is not proven yet.

## What the capture records

Two events per student, nothing else — no page views, no clicks. All paths below are on `main`:

- **Link and cookie** — `apps/web/src/lib/pilot.ts` reads the `src` query parameter, keeps only slugs matching `^[a-z0-9][a-z0-9._-]*$` up to 64 characters (`group-2` and `survey.week1` are valid; anything else is dropped) and stores the value in a first-party cookie named `pilot_source` for 7 days (`Path=/`, `Max-Age=604800`, `SameSite=Lax`, plus `Secure` on https).
- **Capture on any page** — `apps/web/src/components/PilotSourceCapture.tsx`, mounted site-wide in `apps/web/src/app/[locale]/layout.tsx`, stores the source from `?src=` on whatever page the link lands on. It renders nothing and never throws; if cookies are blocked, the signup page still reads the URL directly.
- **At signup** — `apps/web/src/app/[locale]/signup/page.tsx` calls `signUp(email, password, pilotSignupData(currentPilotSource()))`, so the source rides as Supabase signup user metadata (`pilot_source`); `apps/web/src/contexts/AuthContext.tsx` forwards it in the signup options.
- **In the database** — `supabase/migrations/20261208120000_pilot_events.sql` creates:
  - the `public.pilot_events` table with columns `id`, `user_id`, `event` (`signup` or `first_exam_completed`), `source` (null or up to 64 characters), `exam_id` and `created_at`, unique per `(user_id, event)`; RLS is enabled with no policies and every grant is revoked from `anon` and `authenticated`, so clients cannot forge or read a row;
  - a `record_pilot_signup()` trigger on `auth.users` that copies the sanitized `pilot_source` metadata into the `signup` row (re-sanitized server-side; the client's rule is not trusted);
  - a `record_first_exam_completed()` trigger on `public.quiz_attempts` that writes the `first_exam_completed` row — with the exam id — the first time a student finishes an attempt (covers both an attempt inserted already finished and the normal NULL → NOT NULL `finished_at` transition);
  - `pilot_funnel(p_from, p_to, p_window)` with `p_window` defaulting to 7 days, returning `registered`, `registered_with_source`, `solved_in_window` and `share_solved`; execute is granted to `service_role` only.

A Google signup still gets a `signup` row, with a null source — Google signups cannot carry signup metadata.

## Survey draft (five questions, owner to edit before sending)

**DRAFT — the owner edits and approves this before it is sent.** The questions below are a starting point tied to what the pilot measures; they are not approved copy and nothing has been sent.

WhatsApp-ready text, Arabic then English:

```text
استبيان قصير (٥ أسئلة) عن منصة Masar-X:
١. هل أنت مستعد للتسجيل في المنصة الآن؟ (نعم / لا / ما زلت أفكر)
٢. ما هي المواد والفرقة الدراسية التي تحتاجها أكثر؟
٣. كم مرة تحل امتحانات سابقة قبل الامتحان النهائي؟
٤. أين تجد الامتحانات والملازم عادةً؟
٥. ما الذي يمنعك من استخدام منصة واحدة لكل موادك؟
المنصة: https://masnu-x.vercel.app/?src=pilot-dec
```

```text
Short survey (5 questions) about Masar-X:
1. Are you ready to register on the platform now? (yes / no / still deciding)
2. Which subjects and year/semester do you need most?
3. How often do you solve past exams before the final?
4. Where do you usually find past exams and notes today?
5. What stops you from using one platform for all of it?
Platform: https://masnu-x.vercel.app/?src=pilot-dec
```

What each question is for:

1. **Registration intent** — how many students in the group are ready to sign up through the link; the question behind the 50-registered number.
2. **Subject/semester** — which exams the cohort needs first, so the catalog they land on matches what they actually study.
3. **Exam-solving habit** — whether solving a past exam is already part of the routine; the behavior the 30%-solved number measures in the week after registering.
4. **Channel habit** — where the cohort actually gets materials today; confirms WhatsApp groups are the right place for the survey and the link.
5. **Blocker** — the objection that would keep a registrant from solving an exam in the first week; worth hearing before the send, not after.

Tracking link:

- Template: `https://masnu-x.vercel.app/?src=pilot-dec` — use one slug per group (`?src=group-1`, `?src=group-2`, …) to see which group delivered; a slug that does not match `^[a-z0-9][a-z0-9._-]*$` or exceeds 64 characters is dropped and the signup is not attributed.
- Where the link lands: the MASNU-X site at masnu-x.vercel.app; the source is captured on whatever page it opens and is kept for 7 days, so a student who signs up later is still attributed.

## Runbook

Steps in order:

1. **Pick the re-run dates** (owner call; the T0-relative proposal below is the shape, and the calendar dates get recorded on issue #455).
2. **Send the survey** to the cohort's WhatsApp groups with the tracking link, using the draft above after owner edits and approval.
3. **Confirm capture end to end with one real signup**: register through the link, solve one exam, then check as service role that `public.pilot_events` shows that student's `signup` row carrying the source and a `first_exam_completed` row.
4. **Read the two numbers** with the SQL below — service role / SQL editor, owner-side; `pilot_funnel()` is granted to `service_role` only.
5. **Write down pass or fail** against the issue's criteria on issue #455: 50 registered and at least 30% of them solving at least one exam within their first week.

## Read-out queries

The two numbers the issue's criteria feed on. The window dates are placeholders: `T0` is the send day and `T0+7` its calendar end, both owner calls recorded on issue #455. The queries are checked against the actual columns of `supabase/migrations/20261208120000_pilot_events.sql` (`event`, `source`, `created_at`, unique `(user_id, event)`) and the funnel's real signature `(timestamptz, timestamptz, interval)`. Run as service role (SQL editor), once per project that received signups — the survey link points at the MASNU-X site, so the tenant project `rmrzedtoghygshfhxqfp` is the primary read.

**Number 1 — registrations attributed to the survey source** (feeds the issue's 50-registered criterion):

```sql
select count(*) as registered_from_survey
from public.pilot_events
where event = 'signup'
  and source is not null
  and created_at >= '<T0>' and created_at < '<T0+7>';
```

**Number 2 — of the registered, the share who finished at least one exam within 7 days of registering** (feeds the issue's 30%-solved criterion):

```sql
select * from public.pilot_funnel('<T0>', '<T0+7>', interval '7 days');
-- columns: registered | registered_with_source | solved_in_window | share_solved
```

Notes:

- The window is `[from, to)`: from T0 midnight to T0+7 midnight covers the send week inclusive, matching the migration's own example `select * from public.pilot_funnel('2026-12-08', '2026-12-16');`.
- `registered_with_source` in the function output is the same number as the first query; `share_solved` is computed over all signups in the window — survey, direct and Google — exactly as the migration implements, and a student counts as solved when the first finished exam lands within 7 days of the signup row.

## Re-dating proposal (T0-relative)

- **T0** — the day the survey goes out; the calendar date is an owner call, recorded on issue #455.
- **T0+7** — the read-out, one week after the send, matching the issue's one-week count and the funnel's default 7-day solve window.
- Nothing in the schema is date-bound: the window is a parameter of `pilot_funnel(p_from, p_to, p_window)`, so re-dating means new date literals in the read-out queries — no migration and no code change.
- Rows are once-per-student forever (unique `(user_id, event)`), so a re-run measures from the table's true start rather than from zero; a clean restart would be a deliberate, owner-approved data deletion and is not part of this proposal.
