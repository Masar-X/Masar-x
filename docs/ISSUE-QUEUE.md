# Issue queue

Living order for the open issues, replacing the 2026-11-22 tables in #290 as the
source of truth for what to do next; #290 stays open as the tracker that points
here and records what lands. Regenerate this file when the set of open issues
changes; do not append history to it.

**Grounded at** `Masar-X/Masar-x` `main` = `ce2e96b` (2026-12-12). The open set was
read from the issues API, not from the November text: 13 open issues, including
#290 itself.

## 0. What changed since the 2026-11-22 sweep

The sweep filed 16 tickets (#275-#290). Thirteen of the fifteen items are closed.
What is left from that set is #289 (the owner register, still open by design) and
#290 (this tracker).

The 2026-11-22 sweep was followed by #350 (mobile store launch, opened
2026-11-26) and eleven December tickets: #451-#455 and #457-#459 (sponsorship,
pricing, content policy, product boundary, the Dec 15 pilot — #456, the pilot
instrumentation, is closed), #464 (brand logo ladders) and #465 (official vs
community material).
Three of those now carry merged specs: 071 for #465, 072 for #453, 073 for #451.
None of the three is implemented.

## 1. Lane A — owner decisions that unblock other work

These are not agent work. Each one gates something below it.

| # | Item | Gate it releases |
| --- | --- | --- |
| #455 | Run the Dec 15 pilot (50 registered, 30% solving an exam) | The only demand evidence. Feeds #454's audience numbers and the faculty pitch. Has a hard date. |
| #457 | Pricing model: free pilot semester, then a one-time setup fee, sponsorships and exam-prep as the recurring layer | #454 and the faculty pitch. |
| #452 | Flat fee per placement, not revenue share | #454's placement options and the first sponsor conversation. |
| #459 | Product boundary (hub beside the portal and Moodle) and bring-your-own-key AI | The faculty pitch, and the assistant's cost model. |
| #458 | Content permission and copyright policy, plus the report and takedown path | #465's official-material question: hosting a lecturer's material without this policy is the risk #465 exists to manage. |

## 2. Lane B — engineering that unblocks revenue

Ordered. Each depends on the one above it.

| # | Item | State | Dependency |
| --- | --- | --- | --- |
| #453 | Opportunities tab, sponsor and training content out of the study flow | Spec 072 merged (PR #486). Implementation not started: no `sponsor_placements` migration and no `/opportunities` route on main at `ce2e96b`. | None. This is the surface everything else places into. |
| #451 | Per-tenant sponsorship inventory | Spec 073 merged (PR #487, squash `3d9db73`); tasks merged (PR #490). | #453's implementation: 073 builds on 072's table. Owner gates D1-D4 in the spec. |
| #465 | Official vs community course material | Spec 071 merged (PR #483, squash `7bf6ec4`). | Owner gates D2 (who sees official material) and D3 (term granularity). #458 informs D2. |
| #454 | One-page sponsor media kit: audience numbers, audience types, placement options | Not started. | Waits on Lane A, not on #453: it needs #455's numbers, #457's pricing and #452's flat fee. No engineering. |

#465 is independent of the sponsorship chain; it is listed here because it is the
other merged spec waiting on owner answers. #454 is the only entry here that waits
on Lane A rather than on the row above it.

## 3. Lane C — independent engineering

No owner gate, no dependency on the lanes above.

| # | Item | Note |
| --- | --- | --- |
| #464 | Replace the brand logo across web, desktop and mobile icon ladders | The master is staged outside the repo (on the owner's machine at `sandbox/New-Brand-Work/logo.jpeg`), so the work needs the master supplied or committed first. |

## 4. Lane D — owner operations

| # | Item | Note |
| --- | --- | --- |
| #350 | Mobile store launch: EAS secrets, listings, submission | Paid developer accounts in the owner's name. The app has never been in either store. |
| #289 | Owner-action register | Open by design. Needs the corrections from the 2026-12-12 cross-review before it goes to the owner, and no agent work on the ticket itself. |
| #290 | This tracker | Keep open, update as items land. |

## 5. The order this implies

1. **#455 first.** It has a date and everything commercial depends on its numbers.
2. **#457, #459, #452** next: decisions the owner can make in one sitting, and each
   one releases a document or a conversation below it. **#454** (the media kit)
   lands once #455's numbers and those three answers exist.
3. **#453's implementation** starts as soon as the owner clears it, because #451
   cannot be built before it.
4. **#458** alongside, because it decides how #465's official material may be hosted.
5. **#465's implementation** once D2 and D3 are answered.
6. **#451's implementation** once #453 lands and D1-D4 are answered.
7. **#464** whenever the master is available; it blocks nothing.
8. **#350** when the owner opens the store accounts.

## 6. Dependency sketch

```
#455 pilot ──► audience numbers ──► #454 media kit ──► sponsor outreach
#457 pricing ──► #454
#452 flat fee ──► #454
#459 boundary + BYO key ──► faculty pitch
#458 content policy ──► #465 D2
#453 implementation ──► #451 implementation ──► inventory sold per tenant
#465 D2, D3 ──► #465 implementation
#464 (independent)   #350 (owner)   #289 (owner)
```

## 7. Not in this queue

- **Pull requests.** PR triage is not issue work; a PR that needs a decision is
  handled on the PR.
- **Closed items.** #275-#288, #456 and the closed December fixes are not queue
  entries, and the spec PRs #483, #486 and #487 are closed too. Their squash SHAs
  live in `docs/spec-ledger.md`.
- **Spec-first work without an issue.** New features become an approved spec per
  I11 before they become an issue; filing both would duplicate the flow.

