# Phase 2 · Convert relevant visitors

[Progress](README.md) · Weeks 2–3 · Depends on Phase 1 measurement and audience decision

Goal — visitors can recognise their problem, see credible proof and choose a relevant next step on mobile or desktop.

## Will · Decisions and content

- [x] UK architecture practices come first. Lead with finding technical drawings. Keep general automation one click away. Keep prices on existing service pages until confirmed.
- [ ] Review the fictional standing seam roof example, the reuse of the About page headshot and the proposed 30-minute discussion. Confirm which buyer roles and other recurring problems to prioritise.
- [ ] Verify £1,495, £4,595 and £6,950 pricing, VAT treatment, exclusions and turnaround before extending pricing beyond the existing service pages. Supply permission and evidence before adding client results.
- Ask five representative prospects what they think is offered, who it serves, what it costs and what they would click next. Log anonymised objections and the first confusing section.

## Local implementation · 14 December 2026

The [home page](http://localhost:3000/) and [architecture hub](http://localhost:3000/industries/architecture) are ready for review. The sample drawing is illustrative. Text 2 Quiz is explicitly presented as a separate experiment. The homepage links to services for technical detail instead of repeating a stack list. See the [tracker](README.md#evidence-log) for checks and baseline observations.

Before release, verify the final copy, preview the branded pages on a physical phone and confirm the live booking and analytics journeys. After release record the deployment ID and compare qualified calls, landing-page sessions, booking click sessions and confirmed bookings by device over 28 complete days. Separate general, audit and drawing-search journeys. Use the same consent and traffic exclusions on both sides. Pre-release booking session counts remain unknown.

## Codex · Delivery sequence

1. Inventory app/page.js, components/HeroSection.js, Header.js and CTASection.js. Map existing links and capture desktop and mobile screenshots. Keep URLs and established colours. Shorten the hero, lead with the buyer outcome and show direct access to William and confirmed pricing.
2. Build app/industries/architecture/page.js linking audits, technical search, proof and FAQs. Add discoverable navigation, breadcrumbs, metadata, canonical, relevant schema and app/sitemap.js coverage. Link back from services and use distinct search intent.
3. Consolidate repetitive sections. Place an example, relevant evidence, pricing, process, personal introduction and objections in buying order. Move detailed stack information lower. Use labelled prototypes when evidence is missing.
4. Add a mobile booking action after the hero. Reuse the Phase 1 routes, avoid double sticky controls and reserve space for content, consent and keyboard focus. Repair menu focus, Escape, focus return and expanded state.
5. Extend e2e tests and compare against the baseline. Inspect responsive widths from 320 px, zoom, keyboard, reduced motion, one H1, canonical, sitemap, links and booking category. Measure mobile load in the same conditions.

## Acceptance and follow-up

A visitor can reach the architecture hub or general call from the homepage in one action. No controls obscure content. All commercial claims are approved and every path reaches a relevant event or enquiry. Record release date and compare 28-day qualified calls and booking rates by landing page and device. If traffic is sparse, use session counts and interview evidence before choosing a winner. Preserve the prior copy for rollback.
