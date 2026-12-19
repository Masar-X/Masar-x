# Audience numbers — measurement sources (internal)

**Internal working file. This file is not part of the media kit and is never sent to a sponsor.** It backs `docs/sponsors/media-kit.md` and its Arabic twin `media-kit.ar.md`: for every figure the kit can carry, it records the definition, the exact way to measure it against a tenant project, whether it is safe to publish on a sponsor page, and the date it was last measured.

## Rules

- Each faculty is its own tenant: its own deployment and its own Supabase project. Every query below runs against that tenant's project, in the project's SQL editor with an owner or service-role session. The read policies deliberately do not expose these aggregates to clients.
- A figure is published only as the measured aggregate — never row-level data, never a user identity, never an estimate.
- While a figure is unmeasured, both kit files carry the placeholder "TBD - measured before outreach". When a figure is measured: replace the placeholder in both kit files with the value and the measurement date, update the kit's "Last reviewed" line, and fill in "Last measured" here.
- The platform removed page-view and click tracking on purpose (owner directive 2026-10-21, `apps/web/src/lib/analytics.ts`). Do not fill any figure by re-adding tracking.

## Figures

### Registered students

Definition: accounts created on the tenant deployment, all time, unless a campaign window is stated. Staff and test accounts are counted; a sponsor figure should say so when that is material.

Measurement (SQL, tenant project):

```sql
select count(*) as registered from auth.users;
```

For a campaign window, the pilot instrumentation writes one `signup` row per account (migration `20261208120000_pilot_events.sql`, so rows exist only from 2026-12-08 onward), read through the one function that exposes the funnel:

```sql
select registered, registered_with_source
from public.pilot_funnel('2026-12-08', '2026-12-16');
```

- Public-safe for a sponsor page: yes, as a count only.
- Last measured: never measured.

### Weekly active students

Definition: distinct signed-in students seen in a rolling 7-day window — one ping per authenticated app load per UTC day.

Measurement — owner-only source: the tenant's Upstash Redis metrics instance that the admin dashboard reads (`apps/web/src/lib/metrics.ts`). Daily HyperLogLog keys `m:au:<UTC-date>` with a 40-day TTL; the weekly figure is the union of the last 7 day keys:

```text
PFCOUNT m:au:<day-6> m:au:<day-5> m:au:<day-4> m:au:<day-3> m:au:<day-2> m:au:<day-1> m:au:<day-0>
```

PFCOUNT over several keys is a union estimate, not an exact count. Per-day values also surface in the admin metrics (`dailyCounts[].activeUsers`, `getAdminMetrics()`).

- Public-safe for a sponsor page: yes, as a count — the registers are one-way and no user id can be recovered from them.
- Last measured: never measured.

### Exams solved per week

Definition: exam attempts finished by signed-in students in a rolling 7-day window. Guest attempts carry no user id and are excluded.

Measurement (SQL, tenant project):

```sql
select count(*) as exams_solved,
       count(distinct user_id) as students_solving
from public.quiz_attempts
where user_id is not null
  and finished_at is not null
  and finished_at >= now() - interval '7 days';
```

- Public-safe for a sponsor page: yes, as a count only. Row-level security already keeps attempts private between a student and the platform; a sponsor never sees rows.
- Last measured: never measured.

### Subjects and materials coverage

Definition: subjects published on the tenant deployment, and the materials in its library (the `files` rows the materials page lists).

Measurement (SQL, tenant project):

```sql
select (select count(*) from public.subjects where status = 'approved') as subjects,
       (select count(*) from public.files) as materials;
```

- Public-safe for a sponsor page: yes — the public site itself already implies these counts.
- Last measured: never measured.

### First-week engagement (pilot target)

Definition: share of students registered in the pilot window who finished an exam within 7 days of signing up. The kit carries the target (50 registered by 15 December, 30% solving in their first week) and, once measured, the result — never a projection.

Measurement (SQL, tenant project):

```sql
select * from public.pilot_funnel('2026-12-08', '2026-12-16');
```

The `share_solved` column is the figure.

- Public-safe for a sponsor page: yes, as the measured percentage.
- Last measured: never measured (the pilot runs December 2026).

## Per-tenant status

| Figure | MASNU-X (live) | BIS X (registered, not provisioned) |
| --- | --- | --- |
| Registered students | TBD - measured before outreach | no tenant database yet — the figure does not exist |
| Weekly active students | TBD - measured before outreach | — |
| Exams solved per week | TBD - measured before outreach | — |
| Subjects and materials coverage | TBD - measured before outreach | — |
| First-week engagement | TBD - measured before outreach | — |

All figures were never measured as of 2026-12-19. BIS X figures become measurable only after its tenant is provisioned.
