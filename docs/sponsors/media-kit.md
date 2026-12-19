# Masar X — sponsor media kit

*A study hub deployed per university faculty. This page is what a sponsor gets: who the audience is, what a placement is, and where every number comes from.*

Last reviewed: 2026-12-19. Arabic version: `docs/sponsors/media-kit.ar.md`.

## The product

Masar X is a study hub a faculty gives its students: lectures and summaries, the semester timetable, an exam bank with graded attempts, and an AI study assistant, in Arabic and English. Each faculty gets its own deployment with its own audience and its own backend, so a placement runs inside one faculty's students rather than across a mixed platform feed.

What a student sees in a deployment (checked on the live one on 2026-12-08): home, news, subjects, materials, schedules, courses, exams, the Zane assistant, and downloads.

## Audience types

| Tenant | Faculty | Status | Language |
| --- | --- | --- | --- |
| MASNU-X | Assiut National University — Faculty of Computers and Artificial Intelligence | Live at https://masnu-x.vercel.app | Arabic (default), English |
| BIS X | Assiut University — Faculty of Commerce, Business Information Systems | Registered, not provisioned | Arabic (default), English |

A third faculty is a copy of the same deployment with its own brand and backend, so a placement can be offered to a new audience type without rebuilding anything.

## Audience numbers

Every figure on this page is either measured and dated, or the placeholder "TBD - measured before outreach". Nothing here is an estimate, and no figure is published before it has been measured. The definition of each figure and the exact way to measure it are recorded in `docs/sponsors/audience-numbers-sources.md`, the internal working file for this page.

| Figure | MASNU-X — CS students | BIS X — BIS students |
| --- | --- | --- |
| Registered students | TBD - measured before outreach | TBD - measured before outreach |
| Weekly active students | TBD - measured before outreach | TBD - measured before outreach |
| Exams solved per week | TBD - measured before outreach | TBD - measured before outreach |
| Subjects and materials coverage | TBD - measured before outreach | TBD - measured before outreach |

BIS X is registered but not provisioned: the faculty has no deployment and no database of its own, so its figures do not exist yet and its cells stay placeholders until the tenant goes live.

The counts come from the platform's own records, not from a script on the page: the database writes a `signup` row when an account is created and a `first_exam_completed` row once per student when their first exam is finished, and weekly activity is kept as one-way daily registers. A student cannot be counted twice, a refresh cannot inflate a number, and no figure can be tied back to a student.

**Pilot target, not a result:** the first pilot (Assiut, December 2026) aims for 50 registered students by 15 December, and at least 30% of them solving an exam in their first week. The measured figures replace the placeholders above once the pilot is read.

Figures this page deliberately does not carry: downloads, AI questions asked, and the size of any WhatsApp group the platform is shared in. None of them is measurable without the tracking the platform has removed, so none is claimed.

## Placement options

A placement is sold per tenant and per audience type: one faculty's students, not the whole platform. The surface and its rules follow the placement design in specs 072 and 073 of this repository.

| | |
| --- | --- |
| Where it appears | A dedicated Opportunities and Training tab in the deployment's main navigation, next to News — a separate surface for sponsor and training content |
| Where it never appears | Study, quiz, exam and assistant pages. Sponsor content does not interrupt studying |
| Format | A listing entry: optional image, title, one line of copy, an outbound link, and a visible "Sponsored" label |
| Audience targeting | The whole tenant's students, or a single programme inside the faculty where the tenant defines one |
| Duration | A declared window (start and end dates) inside one campaign period: the entry renders from its start date and stops after its end date, without a manual take-down |
| Inventory | Up to six live placements per tenant — the cap the surface is built to render |
| Devices | Web and the desktop app; the mobile app is not part of a placement today |
| Delivery reporting | None — the platform does not count views or clicks on placements, so no impressions report is produced |
| Price | A flat fee per placement per campaign period, agreed with each sponsor. No price is published here, and there is no revenue share in the first campaigns |

The Opportunities and Training area is specified and not built yet, so the first campaigns run when it lands. This page describes the placement as it is designed, not as something a sponsor can book today.

## What this page will not do

- No projected impressions, reach or engagement estimates.
- No numbers carried over from another product, another faculty or another semester.
- No figure without the measurement that produced it.

## Contact

Project: https://github.com/Masar-X
