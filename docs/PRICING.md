# Pricing

How the platform is paid for, recorded in #457 and #452 and pending owner confirmation: a faculty runs a free pilot semester, then pays a one-time setup fee if it converts, and the recurring layer is per-tenant sponsorships plus optional exam-prep bundles sold to students. Prices and commercial terms are agreed with each faculty and each sponsor outside the repo; nothing in this document is a price.

## The model

A faculty runs a free pilot for one semester, with no commitment. If the pilot converts, the faculty pays a one-time setup fee (#457). The faculty never pays a subscription: the recurring layer is per-tenant sponsorships plus optional exam-prep bundles sold to students who want them.

The annual per-student subscription was rejected because public-university procurement cannot approve a recurring per-seat budget line quickly, and a product with no track record has nothing to justify one. A one-time fee is a single decision a dean can make: one payment, once, after a semester in which the faculty's own students already used the platform.

Three things have to be true for the one-time fee to work (#457):

1. The pilot proves student demand.
2. The faculty has a budget that can absorb a one-time purchase.
3. The setup is repeatable per faculty without new engineering each time.

Self-serve billing is out of scope (#457).

## Placement pricing

For the first sponsor campaigns, a sponsor pays a flat fee per placement per campaign period instead of a share of course sales (#452). Revenue share is out of scope for those first campaigns.

A revenue share needs trustworthy attribution of which sales came from the platform, and proving that to a sponsor is slow and easy to argue about. A flat placement fee is one number both sides agree on before anything runs, so the first deals can close without building an attribution system first.

A placement is defined by where it appears and for how long, and it is sold per tenant and per audience type: one faculty's students, not the whole platform (see [the media kit](sponsors/media-kit.md)).

- Where it appears: the opportunities and training area of the deployment, a separate surface for sponsor and training content.
- Where it never appears: study, quiz, exam and assistant pages. Sponsor content does not interrupt studying.
- Format: a listing entry, with a title, short copy, a link and an optional image.
- Duration: one campaign period, agreed per placement.

Inventory comes from the per-tenant sponsorship model: the opportunities surface and its `sponsor_placements` table are designed in `specs/072-opportunities/spec.md`, and the inventory layer over them in `specs/073-per-tenant-sponsorship-inventory/spec.md`.

There are no promo codes, no tracking links and no sales attribution pipeline (#452). The actual numbers are agreed with each sponsor and stay out of the repo; no price is published here, matching the media kit.

## How the faculty might carry the cost

A hypothesis from #457, recorded here as a hypothesis and not a commitment: an optional platform line added to student fees, so the faculty pays nothing from its own budget. The faculty still needs a reason to approve such a line, so the pilot numbers come first.

## Evidence first

The pilot experiment (#455) is what makes the fee arguable, which is why the pilot comes before any pricing conversation. There is no pricing conversation before the pilot numbers exist.

## Status

- Decisions recorded 2026-12, from #457 and #452.
- The faculty-facing fee number is agreed outside the repo.
- Prices, amounts and revenue targets are out of scope for the repo (#457).
