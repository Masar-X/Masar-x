# Masar X — sponsor media kit

*A study hub deployed per university faculty. This page is what a sponsor gets: who the audience is, what a placement is, and where every number comes from.*

Last reviewed: 2026-12-08. Arabic version: `docs/sponsors/media-kit.ar.md`.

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

**This page carries no audience figure yet, on purpose.** The numbers below are what will be published, how each one is measured, and the target the first pilot is measured against. Anything that has not been measured is written as unknown, never as an estimate.

| Number | How it is measured | Where it comes from |
| --- | --- | --- |
| Registered students | Accounts created in the campaign period | A `signup` row the database writes when the account is created |
| Weekly active students | Unique students active in a rolling 7-day window | The daily active-user registers the platform keeps for its own dashboard |
| First-week engagement | Share of registered students who solved at least one exam within 7 days of signing up | A `first_exam_completed` row, written once per student when their first exam is finished |

Both events are recorded by the database itself rather than by a script on the page, so the same student cannot be counted twice and a number cannot be inflated by a refresh. The instrumentation for the two events is being added for the pilot; until it is live the figures are unknown, not estimated.

**Pilot target, not a result:** the first pilot (Assiut, December 2026) aims for 50 registered students by 15 December, and at least 30% of them solving an exam in their first week. The measured figures replace this paragraph after the pilot is read.

Not available today, and therefore not claimed: current registered count, weekly active count, downloads, AI questions, and the size of any WhatsApp group the platform is shared in.

## Placement options

A placement is sold per tenant and per audience type: one faculty's students, not the whole platform.

| | |
| --- | --- |
| Where it appears | The opportunities and training area of the deployment, a separate surface for sponsor and training content |
| Where it never appears | Study, quiz, exam and assistant pages. Sponsor content does not interrupt studying |
| Format | A listing entry: title, short copy, link, optional image |
| Duration | One campaign period, agreed per placement |
| Price | A flat fee per placement per campaign period, agreed with each sponsor. No price is published here |

The opportunities area is specified and not built yet, so the first campaigns run when it lands. This page describes the placement as it is designed, not as something a sponsor can book today.

## What this page will not do

- No projected impressions, reach or engagement estimates.
- No numbers carried over from another product, another faculty or another semester.
- No figure without the measurement that produced it.

## Contact

Project: https://github.com/Masar-X
