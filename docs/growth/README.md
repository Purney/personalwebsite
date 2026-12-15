# Website growth tracker

Continue with the [CRM roadmap and implementation tracker](../crm/README.md) for phases 5–14.

Last reviewed 14 December 2026 · Start here before continuing any phase.

## Current position

| Plan | Codex | Will | Next checkpoint |
| --- | --- | --- | --- |
| [1 · Foundations](01-foundations.md) | Public booking routes observed | Check analytics and contact delivery | Confirm baseline and live reporting |
| [1B · Native booking](01b-native-booking.md) | Live availability verified | [Check delivery and reminder jobs](01b-activation.md) | Controlled booking, cancellation and reminder checks |
| [2 · Conversion](02-conversion.md) | Homepage and architecture hub live 14 December 2026 | Review copy on a phone and gather buyer feedback | Verify live booking attribution and review 15 December–11 January |
| [3 · Demonstration](03-demonstration.md) | Demo and calculator live | Review buyer feedback | Confirm GA4 attribution |
| [4 · Acquisition](04-acquisition.md) | Both guides and index live and listed in sitemap | Review distribution drafts | Verify Google indexing and measure 28 days |
| [Drawing search call preparation](#drawing-search-call-preparation) | Local implementation | Review questions and budget ranges | Verify owner inbox after deployment |
| [Audit and automation preparation](#audit-and-automation-preparation) | Local implementation | Review prompts and estimates | Verify both guest and owner emails after deployment |

**Production serves native booking and Phases 2–4.** Keep the existing Calendly event for fallback until the replacement is verified. Never treat an availability response as a confirmed production booking.

## Audit and automation preparation

14 December 2026 · Native [architecture audit](http://localhost:3000/book/audit) and [automation](http://localhost:3000/book/general) bookings now use the same optional confirmation and private management flow as drawing search. Guests can submit a single task. The audit ranks unique issues. The automation builder accepts repeated steps. Both support custom entries, software and optional estimates, outcomes, blockers, timing and funding readiness.

- **Codex** · Maintain shared submission handling in `components/CallPreparation.js`, the two builders in `components/WorkflowPreparation.js`, prompts in `lib/workflow-questions.js` and the private email analysis in `lib/scheduling/workflow-briefing.js`. The guest receives a preparation link in the confirmation and day reminder until submission. The one-hour reminder remains short. No new environment settings or migration.
- **Will** · Review the example tasks and software. After deployment, use a controlled booking on each route to check the private link, email receipt, correct call type and UK appointment time. Verify no answers appear on the calendar or guest emails, then cancel test appointments. No live messages were sent during local verification.
- **Interpreting value** · Audit estimates use total weekly team hours on the top priority. Automation estimates use team runs per week multiplied by minutes per run, divided by 60. Both use 46 working weeks. Only a supplied target produces a potential capacity figure. Only a supplied cost rate produces a monetary estimate. Validate these assumptions, decision authority and access before recommending a pilot.

## Guest booking emails

14 December 2026 · Local update in `lib/scheduling/guest-email.js`. Confirmations, rescheduling, cancellations and both reminders have HTML and plain-text versions. The display name is William Purnell and replies go to the configured calendar owner. Guests who have submitted preparation answers skip the optional demo prompt. No change to the calendar invitation or reminder schedule.

The worker checks every five minutes. Reminders are due 24 hours and one hour before the appointment. Booking or moving a call inside a reminder window skips that reminder. After deployment, use an authorised test booking more than 24 hours ahead to verify inbox delivery, reply address, local time, private links, reminders and cancellation. Local checks used fictional bookings and mocked delivery.

## Drawing search call preparation

The full path preview beneath the label pattern uses fictional Orchard House values, the visitor’s chosen order and custom labels. Storage and file type affect the example root and extension. The sample stays in the browser. The briefing includes the actual selected pattern and sources.

14 December 2026 · The optional questionnaire appears after confirmation of a native technical drawing search call and through the private management link. No new credentials or database migration required. Leave the other two booking journeys unchanged.

The confirmation screen and email invite guests to personalise their demo. One example is enough. Guests drag or tap labels into the folders and file name boxes and can add custom labels. They can drag an issue sheet, title block, register or other source onto any field or the example search phrase. File types, time and budget estimates are under an optional disclosure. Use the emailed pattern to prepare a fictional example and check whether the practice can find the right revision. A skipped question leaves that information unknown.

- **Codex** · Maintain the fields in `lib/drawing-questions.js` and briefing logic in `lib/scheduling/preparation.js`. Mailgun sends a plain-text summary to the configured booking calendar owner on submission. The database keeps submission status, not answers. No questionnaire answers enter analytics or Calendar. The local sandbox never sends mail.
- **Will** · Review the suggested pilot budget bands and 46-week assumption. After deploying, make a controlled booking and submit a fictional pattern. Confirm inbox receipt, the correct UK meeting time and the absence of answers from the invitation. Cancel the test call. Mailbox retention is separate from MongoDB retention.
- **Example** · 100 team searches per week, 14 minutes today and a four-minute target at £45 per hour imply 766.7 hours or £34,500 of annual capacity. Verify the target, frequency and cost. This figure does not establish willingness to pay.
- **On the call** · Ask who approves a pilot, what evidence would justify the spend, and which project could support a time-limited test. Agree how to check the right revision, search success and time recovered. If a prospect skips the form, use their original booking topic. No briefing is sent without a submission.

## Will · Manual Phase 1 checklist

1. [ ] Review the [Phase 1B activation checklist](01b-activation.md). Hours and daily cap are confirmed. Review retention and mark breaks busy on the business calendar.
2. [ ] Configure isolated preview settings and enable NEXT_PUBLIC_NATIVE_BOOKING in preview first. Verify the worker after deployment.
3. [ ] Review the updated [privacy page source](../../app/privacy/page.js) against your actual processing and retention practices. Confirm GA4 automatic collection, cross-border processing and third-party cookie settings with your privacy adviser where needed. Review Vercel rate limits on POST /api/contact. The code still has per-instance throttling only.
4. [ ] Search Console and GA4 baselines recorded for 14 November–11 December. Add attributable Calendly bookings, qualified calls and the prior comparison period if available. Refresh near release if needed.
5. [ ] Deploy a preview from the reviewed changes. Verify preview hostname authorisation for reCAPTCHA, Vercel environment variables and Mailgun delivery. Submit a controlled enquiry, check both inboxes, and make then cancel an authorised test appointment for each event. Set BOOKING_SITE_URL to the preview origin.
6. [ ] In GA4 DebugView check booking_clicked, booking_confirmed and contact_submitted. Register service as an event-scoped custom dimension. The booking_confirmed key event is already registered. Verify no confirmation on a click alone. Test acceptance, refusal and withdrawal. Exclude test traffic.
7. [ ] Publish the tested revision, record its ID and date here, then repeat the phone checks. Reconcile non-cancelled bookings weekly and review results after 28 complete days. Direct Calendly visits, script blockers and declined analytics can leave bookings outside GA4.

### Legacy fallback only · Native setting disabled

| Public build variable | Site route | Behaviour without configuration |
| --- | --- | --- |
| NEXT_PUBLIC_BOOKING_URL | /book/general | General enquiry form |
| NEXT_PUBLIC_ARCHITECTURE_AUDIT_BOOKING_URL | /book/audit | Enquiry with architecture audit selected |
| NEXT_PUBLIC_TECHNICAL_DETAIL_BOOKING_URL | /book/detail | Existing [Technical Detail Search](https://calendly.com/hello-william-purnell/initial-call) |

The general and audit forms arrange calls by email until distinct events are configured. If an event URL is malformed, verify it and rebuild. Removing a general or audit URL restores its form. If the technical event moves, update its variable before retiring the old event.

## Baseline and results

Pre-change live technical baseline on 13 December 2026 — 21/21 sitemap pages returned 200, matched their canonical and contained one H1. Four tested journeys shared the technical calendar. Production npm audit reported 1 critical, 6 high and 1 moderate package finding. Unthrottled Chromium at 390 × 844 recorded an initial 3.52 s homepage LCP and three repeats of 0.21–0.34 s. These lab observations do not measure real-user performance or rankings.

| Metric | Pre-release 28 days | First 28 days after release |
| --- | --- | --- |
| Dates, timezone and release revision | 14 Nov–11 Dec 2026 baseline | Phase 2 · 404e6ee · 15 Dec 2026–11 Jan 2027 inclusive, Europe/London. Confirm analytics reporting timezone. |
| Search Console impressions, clicks, CTR and position | 14 Nov–11 Dec 2026 · 738 impressions, 4 clicks, 0.54% CTR, position ≈22.9 | Pending |
| Indexed pages and exclusions | Unknown | Pending |
| GA4 sessions by channel and landing page | 58 sessions · 48 direct, 8 organic search, 2 referral · 35 homepage, 12 projects, 3 audit, 3 essential audit, 5 other | Pending |
| Booking click sessions and completed booking sessions | New instrumentation | Pending |
| Enquiry sessions | New instrumentation | Pending |
| Calendly website bookings excluding cancellations | Unknown | Pending |
| Qualified calls, proposals, wins | Unknown | Pending |

Store aggregate numbers only. Unknown is not zero.

## Continuation rules

Read this file, the active phase and the current Git diff before starting work. Recheck whether production matches the last recorded release. Keep completed local work distinct from published changes. For each milestone append a dated entry with owner, paths or revision, checks, evidence, blockers and next action. Update the table and check off manual steps only after confirmation. Do not include personal data, keys or client documents.

## Evidence log

### 14 December 2026 · Codex · Phase 4 local verification

Phase 3 commit `5fed8c2` is followed by the Phase 4 resources index, two drawing archive guides, original diagrams, CSV log and campaign attribution. See the [query map and morning checklist](04-acquisition.md#query-map). No push or publication. Will owns approval, distribution and lead qualification. Codex checks production indexing and attribution after release. The next editorial pair is CAD libraries and SharePoint, pending buyer feedback.

Lint, 39 unit tests, the native 36-page build and 15 Chromium tests passed. Checked static links and sitemap output, both dynamic project links returned 200 locally. Booking checks used simulations. The resources passed width checks at 320, 768 and 1440 px. Single local development LCP samples at 390 / 1440 px were 1796 / 388 ms for the index, 2016 / 348 ms for archive search and 424 / 496 ms for the cost guide. Cache and compilation affect these samples. Repeat on production after launch. Rankings, qualified calls and revenue impact remain unmeasured.

### 14 December 2026 · Codex · Phase 3 local verification

Added the three-record demonstration, search calculator, fictional case study, 60-second captioned video and consent-based events to the technical detail journey. The demo performs local keyword matching. The sample assumptions yield 766.67 hours and £34,500 of capacity. Reviewed mobile and desktop at 390 and 1440 px. Single development samples of largest contentful paint were 1856 and 472 ms respectively. These are lab observations only.

Passed lint, 39 unit tests, a 33-page native production build and 10 Chromium tests, including the consented event payload, video playback and 12 caption cues. Browser bookings used interceptions. No live publication, customer communications or measured client outcomes. See the [morning review](03-demonstration.md#morning-review--14-december-2026) before sharing. Record the release ID, demo starts, completions, qualified calls and wins after launch.

### 14 December 2026 · Phase 2 production verification

Vercel reported dpl_GAynzUe2ZM5ywmTxRF3kkJq43mFo ready at the public domain, created 21:30 GMT. Verified the new drawing-search headline, homepage link and HTTP 200 with the expected heading at /industries/architecture. Git main and origin/main showed 404e6ee. Check live booking, reminders, analytics and contact delivery separately. Review the first 28 complete days from 12 January 2027 and annotate the 1 January booking-window change.

### 14 December 2026 · Codex · Phase 2 conversion

- Will selected UK architecture practices first, finding technical drawings as the main problem and general automation second. Leave prices on existing service pages. See [Phase 2 decisions and remaining work](02-conversion.md).
- Before editing, production deployment dpl_82gWkJSshg2VTPvBfgvdCS8bapnE was ready with the prior homepage and native booking interface. Public availability returned HTTP 200 with slots and no sandbox flag enabled. No appointment or email was triggered. Production reminders, conversion receipt and real delivery remain unverified.
- Local homepage and header route drawing enquiries to /book/detail. The general link uses /book/general. The new /industries/architecture page connects both architecture services and /book/audit. Added schema, breadcrumbs, sitemap coverage, mobile dialog and focus tests. Original copy is in Git revision 04d3f7c.
- Passed lint, 36 unit tests, 33-page native production build, four Chromium conversion tests, 320–1440 px reflow, 200% CSS zoom and 11 local destinations returning HTTP 200. Prettier unavailable. No deployment or live conversion lift claimed.
- Local development server, unthrottled Chromium, reduced motion, fresh page then three repeat visits, network idle. Homepage largest contentful paint in ms at 390 × 844 changed from [1844, 776, 592, 604] to [504, 220, 240, 304]. At 1440 × 960 it changed from [816, 1248, 1552, 1592] to [492, 348, 300, 408]. These short development samples include caching and compilation effects. Repeat on a production preview before attributing a speed improvement.

### 14 December 2026 · January booking rules

Will clarified that weekday starts every half-hour from 09:00 to 18:30 London time and zero extra buffer apply immediately. The 28-day booking window changes to seven days at 00:00 London time on 1 January 2027 for new bookings and reschedules. Keep 24 hours’ notice and four website calls per London day. Existing appointments remain valid. The public site requires the updated native booking code to be deployed and enabled.

All 36 tests passed after the clarification. The local Google Calendar preview showed half-hour starts through 18:30, no later starts and availability beyond seven days in December. Use npm run dev:booking for local Google availability with simulated reservations, or npm run dev for the existing offline sandbox on this checkout.

### 14 December 2026 · Local booking sandbox

Reproduced the missing-configuration 503 on localhost. Enabled the [development-only sandbox](01b-activation.md#local-interactive-test) on this checkout. Verified 200 for slots, five API tests and a Chromium mobile run covering all three services, creation, rescheduling and cancellation. Live provider delivery and hosted preview remain open.

### 14 December 2026 · Atlas and Vercel

- Final checks passed for 30 tests across nine files, cron JSON and git diff --check. The application Calendar adapter successfully read the business calendar's booking window. No appointments or messages were created. The requested preview address matches the production owner, which the hosted preview guard rejects. Keep production tokens out of hosted previews. A private secondary calendar with a distinct ID can be used for local testing after approval. Confirm hosted preview credentials and the preview hostname separately.

- Created [William Purnell](https://cloud.mongodb.com/v2/6b204ca0765ddc9135eacd76#/overview) in Ecommerce. The bookings cluster uses the free AWS Ireland tier. Each database has its own readWrite user restricted to that database and cluster. After initial testing with a six-hour single-IP rule, Will chose permanent IPv4 access for Vercel dynamic egress. Atlas reported 0.0.0.0/0 active. This applies to the entire Atlas project. No static IP subscription was purchased.
- Verified wp_booking_preview and wp_booking_production with the application's initialiser. Both passed index, organiser lock, cross-database denial and transaction rollback checks. Two concurrent preview requests for one slot yielded one reservation and one 409. Verified removal of synthetic reservations. No Calendar or email writes. Local Node SRV lookup failed with ECONNREFUSED. The checks used TLS with the replica hosts and options resolved by Windows DNS.
- Linked [wills-freelance-website](https://vercel.com/purneys-projects/wills-freelance-website) on Pro. Verified seven new production variables by name. Existing Mailgun and reCAPTCHA settings were preserved. No feature flag or deployment. The five-minute worker schedule in vercel.json takes effect on production deployment. Check network access first. Vercel currently selects iad1 and Node 22.x. The repository requires Node 24, so confirm the build runtime in preview.

### 14 December 2026 · Google Calendar owner verified

William Purnell Bookings received the approved availability and owned-event permissions for hello@william-purnell.com. The local helper created .env.booking.local and git check-ignore confirmed its exclusion. A fresh token exchange, a 24-hour free/busy query and an accessRole-only events query all returned HTTP 200. Google reported owner access. No event details were fetched, no appointments changed and no invitations were sent. Hosting secrets, live MongoDB, reminder scheduling and end-to-end preview tests remain open.

### 13 December 2026 · Google Auth Platform configured

Google confirmed the internal OAuth configuration for William Purnell Bookings. Saved calendar.freebusy and calendar.events.owned in Data access. Created one Desktop app client named William Purnell Bookings Calendar. Verified its downloaded JSON belongs to william-purnell-bookings and contains the expected desktop credential fields. The file is outside the repository in the local Downloads folder. Do not create a duplicate client. Calendar owner consent and live read verification are separate steps.

### 13 December 2026 · Google Cloud project and Calendar API

Created William Purnell Bookings (william-purnell-bookings) under william-purnell.com in the business Chrome profile. Verified Google Calendar API enabled in API/Service details. No trial or billing setup was requested. OAuth configuration started with the business support email and Internal audience. Verify the contact step and Finish screen before creating the Desktop app client. No client or authorisation token has yet been verified. Continue in the existing project.

### 13 December 2026 · MongoDB cutover and Google Cloud access

Will selected MongoDB for Phase 1B. The MongoDB driver replaces pg and the isolated MongoDB replica-set tests replace PGlite. The old SQL setup is retired. Configure MONGODB_URI and MONGODB_DB per environment using the [activation guide](01b-activation.md). No live database credentials were present locally and no remote data was copied, modified or deleted.

Local verification on MongoDB 8.2.11 passed all 30 tests including simultaneous slot and daily-cap conflicts, reservation moves, retry recovery and stale worker protection. Both production builds passed, with five native and four fallback Chromium tests against simulated integrations. Production dependency audit reported zero findings. Prettier was unavailable. Default build remains on fallback.

Google Cloud initially requested identity verification for hello@william-purnell.com. Resume by checking the signed-in account and project, enabling Calendar API, configuring the consent screen and creating the Desktop OAuth client for scripts/calendar-authorise.mjs. Record project and verification status only. Keep credentials outside version control.

### 13 December 2026 · Codex · Original Phase 1B implementation (database superseded by MongoDB)

The [detailed plan](01b-native-booking.md) was saved before implementation. Will selected the custom scheduler. This supersedes the Calendly account setup in Phase 1. Continue with the [activation runbook](01b-activation.md) and record deployment evidence here.

- Three existing booking URLs now support native mode. Added local-time slot selection, service questions, consent-based confirmation, private changes and cancellation, and a fallback email address.
- Added Google OAuth helper, availability, Meet invitations, PostgreSQL reservation and recovery, shared rate limits, Mailgun communications and a protected scheduled endpoint. No secrets generated or committed. No hosted resources, calendar, mail, scheduled jobs or deployment changed.
- Verified 28 tests across nine files including migration and lifecycle tests in PGlite, plus lint, production builds in both modes, Chromium with simulated integrations, helper syntax, production audit (zero findings) and whitespace review. Prettier unavailable. PGlite is an isolated test engine. Hosted PostgreSQL concurrency, live OAuth, mail delivery, real calendar invitations, timed worker execution and GA4 receipt still need preview validation.
- Production uses hello@william-purnell.com by default. Current default build retains the Phase 1 behaviour. New scheduling requires explicit activation. Pending calendar confirmations can complete after a visitor leaves, so reconcile GA4 against actual calendar records.

### 13 December 2026 · GA4 baseline and key event

WilliamPurnellWebsite property 500041289, Traffic acquisition and Landing page reports, 14 November–11 December 2026. 54 active users, 53 new users, 58 sessions, 17 engaged sessions (29.31%), 3 seconds average engagement per session and 202 events. Zero recorded key events cannot establish whether any calls were booked. Organic Search includes search engines beyond Google. Search Console clicks and GA4 sessions are different measures.

Registered booking_confirmed using Create with code, once per event, no default monetary value. Verified its row in Admin → Events → Key events. GA4 indicated no stream data yet. Production delivery remains unverified.

Will has one Calendly link. The three-event setup below and in the original plan is optional. Before creating extra links choose between a single general-purpose discovery event across the three service routes, a Google appointment schedule or a custom Google Calendar booking flow. The current code rejects duplicate Calendly URLs and would need updating for a shared event. No scheduling configuration changed.

### 13 December 2026 · Search Console baseline supplied by Will

Domain william-purnell.com, Web (text-based), 28 days ending 11 December. Daily rows and device totals agree. Average position is estimated from rounded daily positions weighted by impressions. The search period is independent of the eventual release date.

| Segment | Clicks | Impressions | CTR | Average position |
| --- | ---: | ---: | ---: | ---: |
| UK | 4 | 105 | 3.81% | 28.20 |
| Desktop worldwide | 3 | 122 | 2.46% | 24.34 |
| Mobile worldwide | 1 | 612 | 0.16% | 22.58 |
| Tablet worldwide | 0 | 4 | 0% | 21.50 |
| Architecture audit page | 3 | 14 | 21.43% | 22.71 |
| Technical Detail Search page | 0 | 1 | 0% | 2.00 |
| CRM and email automation page | 0 | 262 | 0% | 19.75 |

Use the property totals above. Page clicks sum to five and visible queries report no clicks, so neither breakdown reconstructs the property total. On 3 December 374 impressions produced no clicks. Inspect that date by country, page and device before drawing conclusions about mobile CTR. The audit page merits further testing, with too little evidence to estimate sustainable demand.

### 13 December 2026 · Codex · Phase 1

- Upgraded Next.js and eslint-config-next to 16.5.1, Sharp to 0.35.6 and refreshed affected lockfile dependencies. No forced audit fixes.
- Centralised event selection in lib/booking.js, added three noindex booking routes, matched service links and updated schema, forms and email. Scheduling uses the embedded calendar with a direct fallback.
- Changed app/api/contact/route.js to notify William before sending the acknowledgement. Verification fails closed on timeout. Provider errors are redacted. Acknowledgement failure no longer requests a duplicate submission. There is no durable outbox or automatic retry.
- Added opt-in Google and Vercel analytics, preference changes, service-level events, origin and frame checks, and per-widget confirmation deduplication. Calendly processes scheduling separately. reCAPTCHA loads on interaction.
- Real Calendly event title verified in local Chromium at 390 px. Mail delivery and confirmation messages were simulated. No meetings, account changes, deployment or real enquiries were made.
- Final local checks passed on Node 24.18.0. npm run lint, npm test (17/17), npm run build (29 static pages), Playwright Chromium (4/4), git diff --check and npm audit --omit=dev (0 findings). npm ls verified a shared Sharp 0.35.6 and Mailgun using Axios 1.22.0 with follow-redirects 1.16.3. Prettier was not installed, so formatting was reviewed manually.
- Remaining work belongs to the manual checklist above. After release, use the recorded results to choose the Phase 2 audience and copy.
