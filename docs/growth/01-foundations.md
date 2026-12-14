# Phase 1 · Protect leads and measure bookings

[Progress and release checklist](README.md) · Week 1

**Decision update, 13 December 2026.** [Phase 1B](01b-native-booking.md) supersedes the Calendly-specific setup below. Use the [native activation checklist](01b-activation.md). The existing widget remains a fallback.

Goal — preserve every genuine enquiry, route each visitor to the right conversation and measure completions separately from intent.

## Codex work in dependency order

1. Review package.json and package-lock.json, upgrade affected production packages within the current framework generation, verify installed versions and run npm audit --omit=dev. Record residual exposure and any breaking changes.
2. Centralise three appointment types in lib/booking.js. Route the header, hero, CTA, audit packages, calculator, detail search, form, confirmation email and structured data through the same destinations. Never reuse the detail-search appointment for unrelated work. Provide a service-specific enquiry when scheduling is unavailable.
3. In app/api/contact/route.js validate before Mailgun, notify William first and separate optional acknowledgement failure from lead failure. Redact provider errors, bound verification time and test rejected and partial deliveries with mocks.
4. In app/layout.js and components, delay optional analytics until acceptance, offer equal refusal and a persistent settings control. Explain analytics, verification, scheduling and mail processing in app/privacy/page.js. Keep the site usable after refusal.
5. Measure booking_clicked on the originating page, booking_confirmed only from the expected Calendly widget and contact_submitted after the server accepts the enquiry. Send a fixed service category only. Never include form fields or the Calendly payload. Keep confirmed appointments in Calendly as the reconciliation source.
6. Run lint, Vitest, production build, Playwright and production audit. Exercise both choices, withdrawal, the three routes, wrong-origin messages and failed mail. Update the tracker with results and deployment status.

## Will · Accounts and release

- Create or identify a general discovery event and an audit consultation event. Confirm duration, timezone, available hours, buffer, conferencing and confirmation text. Keep Technical Detail Search separate. Supply public event links only.
- Set the public build variables listed in the tracker. Review privacy wording against real processing, retention, vendors, international transfers and your lawful bases. Review Google Analytics automatic collection settings and redact URL parameters. Confirm the deployment environment contains the existing private mail and verification keys.
- Capture the baseline below **before release**. Deploy a preview and perform authorised test bookings and a test enquiry. Check your inbox and acknowledgement, Calendly, and GA4 DebugView. Cancel test meetings and exclude test data. Mark booking_confirmed as a GA4 key event. Release only after the preview matches expectations.
- After release, check the three production journeys from a phone, verify no unexpected third-party analytics before opt-in, and record deployment date and revision. Monitor delivery failures and reconcile confirmed appointments weekly. If routing fails, remove the affected event variable and rebuild to restore the enquiry fallback.

## Measurement protocol

Use the last 28 complete, available days before deployment, then the preceding 28 days for comparison. Use identical date ranges across sources and note reporting timezone and Search Console lag. Record aggregate counts in the tracker, never customer exports. In Search Console use Web performance, UK and all countries separately, top non-brand queries, landing pages, devices and indexing exclusions. In GA4 use session source/medium, landing page, sessions, and distinct sessions containing each event. In Calendly count non-cancelled website appointments where attributable. Separately record qualified calls and proposals from your records.

Booking rate = sessions containing a confirmation divided by measured sessions. Report the counts and consent coverage beside it. A new event has no historical baseline. Label unavailable values unknown. Do not infer a drop from narrower consent coverage or equate clicks with appointments.

## Exit

Local checks green, three matching live destinations, live receipt and analytics verified, baseline dated and release recorded. Until external checks pass, report implementation and launch separately.
