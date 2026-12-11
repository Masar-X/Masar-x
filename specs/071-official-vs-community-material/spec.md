# Spec 071 — Official course material vs student contributions (#465)

## 1. Context & problem statement

Today the platform has one pool of subject material. `public.summaries` holds
`title`, `subject` (text), `year`, `department`, `content`, `pdf_url`,
`youtube_url`, `contributor_name`, `user_id`, `lecture_key`, `lecture_id` and a
`status` constrained to `pending | approved | rejected`. A doctor's upload and
a student's upload are the same kind of row; nothing in the schema says who
vouched for the content, nothing records a term, and the UI shows one list.

That causes three problems the mentor discussion named:

1. **Changing lecturers and syllabus.** A new lecturer means new material for
   the same subject, with no way to archive the old term's content without
   deleting it.
2. **Copyright.** When the lecturer is not on board, student material and
   lecturer material sit in the same place, with no visible separation of who
   produced what.
3. **ZANE accuracy.** The assistant cannot prefer official material, and cannot
   say when an answer comes from a student summary.

This spec covers the schema, the permission boundary, the two-tab surface and
the assistant's provenance rule. It is spec-first per I11 because it adds a
permission boundary and an owner-visible policy.

### 1.1 What the code says today (read on `main` f8480860)

- `public.summaries` — the single material pool, as above.
- `public.subject_lectures` — the admin-managed lecture index (`subject`,
  `lecture_key`, `lecture_label`, `order_index`). No term.
- `public.admins` — `role in ('admin','doctor','student_admin')`. `doctor`
  already drives the admin shell (`Sidebar`, `AdminCommandPalette`, profile
  labels), so a doctor-facing surface is not new to this codebase.
- UI: subject page → `SubjectDashboard` (lecture list + exams) → lecture detail
  with content tabs; uploads arrive through `add-file`, `add-video`,
  `edit-summary`.
- `course_summaries` belongs to TRW premium courses (`useCourseDetail`), not to
  subject material. Out of scope, and named here so nobody builds on it.
- **Open fact for the probe:** no RLS policy for `public.summaries` appears in
  the migration set, yet approved rows are surfaced by `app/sitemap.ts`. The
  effective read policy has to be confirmed before the split, because the
  official/community rule extends it.

## 2. Architecture & design

### 2.0 Probe first (read-only, before any code)

Confirm on the live database: the effective SELECT policy on `public.summaries`
and who it admits (anon, authenticated, enrolled only); the distribution of
`status`; whether `lecture_id` or `lecture_key` is the populated link; and how
many subjects already have more than one `year` value, which decides whether the
term chip ships in phase 2 or waits.

### 2.1 Migration — one idempotent file

```sql
alter table public.summaries
  add column if not exists source text not null default 'community'
    check (source in ('official','community')),
  add column if not exists verified_by uuid references auth.users(id),
  add column if not exists verified_at timestamptz,
  add column if not exists term text;          -- '2026-fall'; null = unspecified

alter table public.subject_lectures
  add column if not exists term text;
```

Existing rows backfill to `community`, which is truthful: everything on main
today arrived through the student path. `status` keeps its meaning for community
rows (moderation queue); for official rows it is set to `approved` on insert, so
every existing query that filters `status='approved'` keeps working unchanged.

### 2.2 RLS

- Insert `source='official'`: only `admins.role in ('doctor','admin')`.
- Insert `source='community'`: unchanged from today.
- Update `verified_by` / `verified_at` / `source`: admin/doctor only, and never
  by the uploader on their own row.
- Select: official rows follow the same visibility the probe confirms for
  approved rows; community rows stay `status='approved'` gated.
- A doctor's own row must not be self-verifiable through the API: the
  verification columns are written by a trigger or by an admin-role check, not
  by the client payload.

### 2.3 UI — two tabs

Content area inside the subject/lecture view:

- **Official Material** — `source='official'` rows, each with a badge. Badge
  wording depends on D1 below.
- **Student Hub / Community** — `source='community'` rows with `status='approved'`,
  under a standing notice: "Unofficial student summaries and practice sets."
- Tabs, not colour: colour alone fails accessibility and cannot carry a legal
  distinction.
- Empty official tab is a legitimate state with its own copy ("No official
  material for this course yet"), never a prompt to fill it with community
  content.
- Term chip on the subject when more than one term has content; the newest term
  is the default and older terms stay reachable, which is the archival behaviour
  the issue asks for.

Per I17 the UI phase lands with Playwright coverage of both tabs in `ar` and
`en`, plus before/after screenshots committed under `docs/media/`.

### 2.4 ZANE

Retrieval for a subject prefers `source='official'`; when an answer draws on
community material it says so ("from a student summary"). The prompt carries the
provenance label, not the model's own judgement of the source. This changes what
the assistant asserts about a course, so it is specified here rather than added
later as a tweak.

## 3. Behaviour preservation & regression strategy

- Every existing `status='approved'` query keeps returning the same rows, because
  official rows are inserted as approved and community rows are untouched.
- `sitemap.ts`, `summaries/[summaryId]`, `useQuizzesData` and `edit-summary` keep
  working without edits in phase 1; phase 2 touches only the content tabs.
- No row is deleted or re-keyed; `subject` stays text, and `lecture_id`/
  `lecture_key` keep their current meaning.
- The mobile app reads material through its own screens; phase 1 adds columns
  with defaults, so it is unaffected until it opts into the tabs.

## 4. Test specification

- Migration test: re-running the migration is a no-op; the check constraint
  rejects an unknown `source`; existing rows read `community`.
- RLS tests (`supabase/tests/rls-verify.sql` section pattern): a `student_admin`
  insert with `source='official'` fails; a `doctor` insert succeeds; a
  `student_admin` update of `verified_by` fails; anon select of an official row
  matches the policy the probe established.
- Component tests: tabs render the right rows per source, badge only on official
  rows, notice only on the community tab, empty-official copy.
- E2E (I17): both tabs in `ar` and `en`, before/after screenshots.
- ZANE: a unit test on the context builder asserting official rows precede
  community rows and that community rows carry the provenance label.

## 5. Atomic execution plan

1. **Probe** (§2.0), read-only, posted as a comment on #465.
2. **Phase 1 — schema, RLS, read-only tabs.** Migration + policies + tabs
   reading `source`, with everything existing backfilled as community. No upload
   path changes. One PR.
3. **Phase 2 — doctor upload path, badge, term chip.** Gated on D1 and D2.
4. **Phase 3 — ZANE provenance.** Context builder + prompt label + tests.

Each phase is its own PR against `main`; phase 1 does not wait on the answers to
D1-D4 because it only reads the new column.

## Owner gates (decisions, with a recommended default)

**D1 — Who uploads official material?**
- (a) doctors sign in with the existing `doctor` role and upload themselves;
- (b) an admin uploads on the doctor's behalf;
- (c) both.
- *Recommended: (c).* The role already exists and drives the admin shell, and an
  admin fallback is what makes the first months workable when a doctor will not
  sign in.
- *Consequences:* under (a) the badge may say "Approved by the course doctor"
  truthfully. Under (b) it must not name the doctor; it reads "Approved by the
  faculty" and `verified_by` records the admin. Under (c) the badge wording
  depends on the uploader's role, so the copy has two variants.

**D2 — Who can see official material?**
- (a) everyone, including logged-out visitors; (b) signed-in students only.
- *Recommended: (b), matching the probe's finding for approved rows.* If the
  probe shows approved rows are already public, (a) is the no-change option and
  (b) would be a new restriction to justify.
- *Consequences:* (a) means the official tab is indexable and can appear in the
  sitemap; (b) keeps lecturer material behind auth and out of search engines,
  which is the safer default for copyright.

**D3 — Term granularity?**
- (a) per subject; (b) per lecture.
- *Recommended: (a).* Lectures already belong to a subject, and a subject-level
  term is what the archive use case needs; per-lecture terms multiply the
  bookkeeping for no gain.
- *Consequences:* (b) allows a mid-term syllabus change to be modelled per
  lecture, at the cost of a term selector in every lecture.

**D4 — Does a doctor's upload need review?**
- (a) no review, it is official on insert; (b) an admin verifies before the
  badge appears.
- *Recommended: (a) for `doctor`, (b) for `admin` uploads on a doctor's behalf.*
- *Consequences:* (a) trusts the role and keeps the path short; (b) adds a queue
  that someone has to work, and until it is worked the official tab looks empty.

## Non-goals

- Migrating existing rows to official. Everything on main is community until a
  doctor or admin marks it otherwise.
- A second table. The split is a column, not a parallel schema.
- TRW `course_summaries`, and the retired `/materials` surface.
- Changing how community rows are moderated today.
