# Spec 071 — Official course material vs student contributions (#465)

## 1. Context & problem statement

Today the platform has one pool of subject material. `public.summaries`
(`supabase/migrations/20261031000000_baseline.sql:178`) holds `title`,
`subject` (text), `subject_id` (uuid, added by
`supabase/migrations/20261107030416_subject_anchoring.sql:7` and filled by
`sync_subject_id()`), `year`, `department`, `content`, `pdf_url`,
`youtube_url`, `contributor_name`, `user_id`, `lecture_key`, `lecture_id`,
`status` (`pending | approved | rejected`), `created_at` and `updated_at`.
A doctor's upload and a student's upload are the same kind of row; nothing in
the schema says who vouched for the content, nothing records a term, and the UI
shows one list.

That causes three problems the mentor discussion named:

1. **Changing lecturers and syllabus.** A new lecturer means new material for
   the same subject, with no way to archive the old term's content without
   deleting it.
2. **Copyright.** When the lecturer is not on board, lecturer material and
   student material sit in one pool with no visible separation of who produced
   what.
3. **ZANE accuracy.** The assistant cannot prefer official material, and cannot
   say when an answer comes from a student summary.

This spec covers the schema, the permission boundary, the two-view surface and
the assistant's provenance rule. It is spec-first per I11 because it adds a
permission boundary and an owner-visible policy.

### 1.1 What the code says today (read on `main` f8480860)

- **Read policy exists and is public.** `"Anyone can view approved summaries"`
  (`baseline.sql:4213`) is `FOR SELECT TO public USING (status = 'approved')`,
  and `summaries_select_own_or_admin` (`baseline.sql:4216`, recreated in
  `supabase/migrations/20261129120000_ws5_db_batch.sql:47`) adds own-or-admin
  for authenticated users. Approved rows are readable by `anon` today, which is
  why `apps/web/src/app/sitemap.ts:62` can list them.
- **Write policies are permissive and broad.** `summaries_insert_authenticated`
  (`baseline.sql:4215`) lets any authenticated user insert with
  `auth.uid() = user_id`; `summaries_update_own_or_admin` (`baseline.sql:4217`,
  recreated `ws5_db_batch.sql:50`) lets an uploader update their own row,
  `source` and `verified_by` included.
- **The only status guard is on UPDATE.** `summaries_status_guard`
  (`baseline.sql:1686-1708`, trigger at `:3908`) fires on `UPDATE OF status`;
  nothing forces a value on INSERT, so a client can already insert
  `status='approved'`.
- **The role helper is coarse.** `public.is_admin()` (`baseline.sql:1438-1447`)
  is true for any row in `public.admins`, so it admits `student_admin` as well
  as `admin` and `doctor`.
- **A view sits between the table and the assistant.**
  `public.summaries_with_ratings` (`baseline.sql:3812-3829`) is an
  explicit-column view over `summaries` joined to `reviews`, granted to `anon`
  (`baseline.sql:4423`), and ZANE reads it
  (`apps/web/src/lib/student-agent/platformRetriever.ts:140-142`). It does not
  carry `source`.
- **The lecture surface is a four-tab modal.**
  `apps/web/src/components/subject/LectureContentModal.tsx:44-46` holds
  `summaries | videos | files | quizzes`, default `summaries`.
- **`public.subject_lectures`** (`baseline.sql:641`) is the admin-managed index
  with `UNIQUE (subject, lecture_key)` (`baseline.sql:650`) and a `subject_id`
  column added by spec 038. No term.
- **Roles** are `admin | doctor | student_admin` in `public.admins`
  (`baseline.sql:244`), and `doctor` already drives the admin shell
  (`apps/web/src/components/admin-shell/Sidebar.tsx:67,78`,
  `AdminCommandPalette.tsx:45`), so a doctor-facing surface is not new.
- `course_summaries` belongs to TRW premium courses
  (`apps/web/src/app/[locale]/courses/[courseId]/_hooks/useCourseDetail.ts`),
  not to subject material. Out of scope, named so nobody builds on it.
- **Filtering is by subject text, not by id.** `useQuizzesData.ts:74-77` still
  filters `subject` text with `select("*")`; spec 038 kept summaries
  text-scoped and added `subject_id` as an anchor, not a replacement. The
  segments in §2.3 filter the same way the rest of the surface does.

## 2. Architecture & design

### 2.0 Live confirmation before code (read-only)

The migration chain above is what `main` says. Before phase 1 the owner's
project should be checked so we know nothing was added outside the repo:
the effective SELECT/INSERT/UPDATE policies on `public.summaries`, the
`status` distribution, whether `lecture_id` or `lecture_key` is the populated
link, and how many subjects already carry more than one `year`. The last one
decides whether the term chip is worth shipping in phase 2 at all.

### 2.1 Migration — one idempotent file

```sql
-- New role predicate: doctor or admin, NOT student_admin.
create or replace function public.is_doctor_or_admin()
returns boolean language sql stable security definer set search_path to 'public'
as $$ select exists (
  select 1 from public.admins
  where admins.user_id = auth.uid() and admins.role in ('doctor','admin')
) $$;

alter table public.summaries
  add column if not exists source text not null default 'community'
    check (source in ('official','community')),
  add column if not exists verified_by uuid references auth.users(id) on delete set null,
  add column if not exists verified_at timestamptz,
  add column if not exists term text;   -- '2026-fall'; null = legacy/unspecified
```

**`term` and `year`.** `year` stays exactly as it is. `term` is the new archive
key for rows written from now on. No automatic backfill: `year` is free text and
the mapping to `YYYY-fall|spring` is not unambiguous, so guessing would invent
history. Legacy rows keep `term = null` and the UI groups them under an
"Unspecified term" bucket rather than inventing one. If the owner wants them
mapped, that is a one-off script with an explicit table, not a rule here.

`subject_lectures.term` is **not** in phase 1. D3 decides whether terms are per
subject or per lecture; if the answer is per lecture, the same migration must
also change `UNIQUE (subject, lecture_key)` to
`UNIQUE (subject, term, lecture_key)` — otherwise next term's lecture cannot
reuse its `lecture_key` and the archival case fails at insert.

**The view, in the same migration.** `summaries_with_ratings` must expose the
new column or ZANE cannot prefer official material:

```sql
create or replace view public.summaries_with_ratings with (security_invoker=on) as
select s.id, s.title, s.subject, s.subject_id, s.year, s.department, s.content,
       s.pdf_url, s.contributor_name, s.status, s.source, s.term,
       s.created_at, s.updated_at, s.user_id,
       coalesce(avg(r.rating), 0::numeric)::numeric(3,2) as avg_rating,
       count(r.id) as reviews_count
  from summaries s left join reviews r on s.id = r.summary_id
 group by s.id;
```

### 2.2 RLS — replacing, not adding

Every existing `summaries` policy is `AS PERMISSIVE`, and permissive policies
are OR'd. An extra permissive policy would therefore restrict nothing: a
`student_admin` would still insert `source='official'` through
`summaries_insert_authenticated`, and an uploader could still write `source`
and `verified_by` on their own row through `summaries_update_own_or_admin`.
So the existing policies are **replaced**, not supplemented.

```sql
-- Read: community stays public exactly as today; official requires a session.
drop policy "Anyone can view approved summaries" on public.summaries;
create policy "Anyone can view approved community summaries" on public.summaries
  for select to public using (status = 'approved' and source = 'community');
create policy "Signed-in users can view official summaries" on public.summaries
  for select to authenticated using (source = 'official');

-- Insert: the source decides who may write it.
drop policy summaries_insert_authenticated on public.summaries;
create policy summaries_insert_scoped on public.summaries
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and (source = 'community' or public.is_doctor_or_admin())
  );
```

`summaries_select_own_or_admin`, `summaries_update_own_or_admin` and
`summaries_delete_own_or_admin` stay as they are. The update path cannot be
narrowed by a policy without also blocking an owner's legitimate edits, so
`source`, `verified_by` and `verified_at` are pinned by a trigger instead:

```sql
create or replace function public.summaries_source_guard()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.source = 'official' and not public.is_doctor_or_admin() then
      raise exception 'Only a doctor or admin can publish official material'
        using errcode = '42501';
    end if;
    if new.source = 'official' then
      new.status := 'approved';
      new.verified_by := coalesce(new.verified_by, auth.uid());
      new.verified_at := coalesce(new.verified_at, now());
    end if;
    return new;
  end if;
  if new.source is distinct from old.source
     or new.verified_by is distinct from old.verified_by
     or new.verified_at is distinct from old.verified_at then
    if not public.is_doctor_or_admin() then
      raise exception 'Only a doctor or admin can change the material source'
        using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

create trigger summaries_source_guard
  before insert or update on public.summaries
  for each row execute function public.summaries_source_guard();
```

This closes the two holes the review found: a community uploader can no longer
insert `status='approved'` and call it official, and an uploader cannot
re-label their own row after the fact.

**`user_id` on every path.** `user_id` is always the account that wrote the row,
because `auth.uid() = user_id` is what the insert policy checks. An admin
uploading on a doctor's behalf is therefore `user_id = <admin>`,
`verified_by = <admin>`, and the badge reads "Approved by the faculty" rather
than naming a doctor who never signed in. Recording a doctor who has no account
needs a text column, which is D1's decision, not an assumption here.

### 2.3 UI — two views inside the existing summaries tab

`LectureContentModal` keeps its four tabs. The `summaries` tab gains a
two-segment control at its top:

- **Official Material** — `source='official'` rows, each with a badge.
- **Student Hub / Community** — `source='community'` rows with
  `status='approved'`, under a standing notice: "Unofficial student summaries
  and practice sets."

Videos, files and quizzes are untouched. Segments, not colour: colour alone
fails accessibility and cannot carry a legal distinction. The empty official
segment is a legitimate state with its own copy ("No official material for this
course yet"), never a prompt to fill it with community content.

The term chip sits on the subject header once more than one term has content;
the newest term is the default, older terms stay reachable, and legacy rows
(`term = null`) sit in an "Unspecified term" bucket.

Per I17 the UI phase lands with Playwright coverage of both segments in `ar`
and `en`. Before/after evidence is linked in the PR description as permanent
HTTPS URLs; it is never committed under `docs/media/`, per
`docs/agents/references/14-docs-media.md` and `docs/media/README.md`.

### 2.4 ZANE

ZANE reads `summaries_with_ratings` through
`platformRetriever.ts:140-142`. "Prefers official" is expressed in the query,
not in the prompt: order by `(source = 'official') desc, avg_rating desc,
created_at desc`, and label a community-sourced hit in the context it returns
("from a student summary"). The retriever caches its result
(`platformRetriever.ts:133`), so the cache key must include the provenance
preference or a cached community answer can be served for an official one.

This changes what the assistant asserts about a course, so it is specified here
rather than added later as a tweak.

## 3. Behaviour preservation & regression strategy

- Community rows keep exactly today's visibility: `status='approved'` and
  public. The read policy is replaced, not duplicated, so there is one rule.
- `sitemap.ts`, `summaries/[summaryId]`, `useQuizzesData` and `edit-summary`
  keep working in phase 1: they read community rows, which are unchanged.
- No row is deleted or re-keyed. `subject` stays text; `subject_id` stays the
  anchor it already is.
- The mobile app reads material through its own screens and is unaffected until
  it opts into the segments.
- The trigger only rejects writes that are already invalid today (a
  non-doctor claiming official, or a client forging `status='approved'` for
  official material).

## 4. Test specification

- Migration test: re-running is a no-op; the check constraint rejects an
  unknown `source`; existing rows read `community`; the view exposes `source`.
- RLS tests (`supabase/tests/rls-verify.sql` section pattern):
  `student_admin` insert with `source='official'` fails (it is not
  `is_doctor_or_admin`); `doctor` insert succeeds; a community uploader's
  attempt to set `status='approved'` on an official row fails at the trigger;
  an uploader's update of `source` fails; anon select returns community rows
  only; an authenticated select returns official rows.
- Component tests: the two segments render the right rows, badge only on
  official rows, notice only on the community segment, empty-official copy,
  legacy `term = null` lands in the unspecified bucket.
- E2E (I17): both segments in `ar` and `en`, evidence linked not committed.
- ZANE: a unit test on the context builder asserting official rows sort first
  and community rows carry the provenance label, and that the cache key
  changes with the preference.

## 5. Atomic execution plan

Phase 1 waits on **D2** (visibility) and **D3** (term granularity), because
§2.2 encodes the first and §2.1's lecture-term decision encodes the second.
D1 and D4 do not block phase 1: they change the badge copy and the review path,
both phase 2. Each commit runs the full gate list from
`docs/agents/references/08-precommit.md` before the next one starts.

1. `feat(db): summaries source, verified_by and term columns with the source guard`
   — §2.1 plus the trigger, `pnpm types:generate` in the same commit.
2. `feat(db): replace the summaries policies for official vs community`
   — §2.2, with the RLS tests from §4.
3. `feat(db): expose source and term on summaries_with_ratings` — the view, and
   the retriever ordering/cache-key change with its unit test.
4. `feat(web): official and community segments in the lecture summaries tab` —
   §2.3, component tests, I17 evidence linked in the PR.
5. `feat(web): term chip and legacy bucket` — gated on D3.
6. `docs: ledger row 047 annotation` — the follow-up line for spec 047.

## Owner gates (decisions, with a recommended default)

**D1 — Who uploads official material?**
- (a) doctors sign in with the existing `doctor` role; (b) an admin uploads on
  the doctor's behalf; (c) both.
- *Recommended: (c).* The role exists and already drives the admin shell, and an
  admin fallback is what makes the first months workable. This **widens the
  issue's rule** ("Official Material — doctor only"), which is why it is written
  as a gate rather than folded in silently.
- *Consequences:* under (a) the badge may say "Approved by the course doctor".
  Under (b) it must not name a doctor who never signed in; it reads "Approved by
  the faculty". Under (c) the copy has two variants chosen by `verified_by`'s
  role, and recording a doctor without an account needs a text column.

**D2 — Who can see official material?** **This one blocks phase 1.**
- (a) everyone, including logged-out visitors and search engines; (b) signed-in
  users only.
- *Recommended: (b).* Approved community rows are already public
  (`baseline.sql:4213`), so (a) is the no-change option and (b) is a deliberate
  new restriction — which is exactly what the copyright problem asks for.
- *Consequences:* under (a) official material becomes anon-visible and enters
  the sitemap, and §2.2's read-policy split is unnecessary. Under (b) official
  material leaves the sitemap and guests see the segment's empty state; the
  read policy in §2.2 is what implements it.

**D3 — Term granularity?** **This one blocks phase 1's lecture decision.**
- (a) per subject; (b) per lecture.
- *Recommended: (a).* Lectures already belong to a subject, and per-lecture
  terms multiply bookkeeping for the same archive case.
- *Consequences:* (a) keeps `term` on `summaries` only. (b) adds
  `subject_lectures.term` **and** changes `UNIQUE (subject, lecture_key)` to
  `UNIQUE (subject, term, lecture_key)` in the same migration, or next term's
  lecture cannot be inserted at all.

**D4 — Does a doctor's upload need review?**
- (a) no review, official on insert; (b) an admin verifies before the badge
  appears.
- *Recommended: (a) for `doctor`, (b) for admin uploads on a doctor's behalf.*
- *Consequences:* (a) trusts the role and keeps the path short; (b) adds a queue
  that has to be worked, and until it is worked the official segment looks
  empty.

## Non-goals

- Migrating existing rows to official. Everything on main is community until a
  doctor or admin marks it otherwise.
- A second table. The split is a column, not a parallel schema.
- TRW `course_summaries`, and the retired `/materials` surface.
- Changing how community rows are moderated today.
- Recording a doctor who has no account. That needs D1's text column.
