# 6 · Lead intelligence

Prepare an evidence-backed call brief from 5D–E and an approved processing policy.

## Synthetic implementation boundary

Build an isolated local rehearsal with fictional records before connecting 5E. Keep booking synchronisation, real research, model calls and delivery off. Use the existing workflow calculator. Put evidence matching and fit in packages/crm/server/research.js, lifecycle logic in research-briefs.js, examples and presentation in apps/crm/preview and the loopback launcher in scripts/research-preview.mjs. Test missing and conflicting information, structured recommendations, revisions, cancellation, owner decisions and reminders with Vitest and disposable MongoDB. Verify the preview with no production credentials.

## Rehearsal · 15 December 2026

Run `npm run dev:research` from the repository root and open [the local preview](http://127.0.0.1:4317). Use fictional information only. The loopback server has no owner authentication. It uses a disposable MongoDB replica set and a fixed UK clock of 15 December 2026 at 10am. Closing the process discards its data. It does not import the booking database, email transport, external research or AI clients. The MongoDB test binary must be available to the development machine.

| Example | What to check |
| --- | --- |
| Asha Bell | Two firms have the same name. The identifiers select the filing showing £1.85m. Eight people × 12 monthly searches × 15 minutes × 12 months × 50% gives 144 hours of potential annual capacity, valued at £6,480 at £45/hour. Approval sits with both partners. |
| Sam Reed | Turnover and workload are unknown. Compare bottlenecks in an audit. The call falls within 24 hours so the owner reminder is drafted immediately. |
| Ellis Shaw | Repeated rekeying suggests a specific workflow. Finance still needs to approve recurring spend. |
| Jo Grey | No reliable company match. Ignore instructions inside the fictional response. Leave turnover unknown and start with discovery. |

Try changing an offer with a reason. Update the answers and confirm the old decision is visible in the history but requires fresh review. Move or cancel the call to replace or withdraw the reminder. Reset returns to the original scenario while keeping decision history for this process. A reminder is a draft in the rehearsal. There is no clock-driven production worker.

## Codex · synthetic work complete

- [x] Match supplied domain and company number against synthetic candidates. Keep dated filing evidence separate from reported authority and budget.
- [x] Generate local recommendations and call questions. Only controlled need and evidence labels enter the simulated provider. Reject unverifiable outputs and use local rules on failure. The simulation demonstrates the response contract and does not evaluate real model quality.
- [x] Record reasoned decisions by revision. Keep one current document per fictional meeting, with a due time 24 hours before start or immediately for short notice.
- [x] Reuse the workflow calculator. Leave incomplete estimates unknown. Check the [test scenarios](../../packages/crm/server/research.test.js) and run `node scripts/research-browser-check.mjs` against a fresh preview with Chrome installed. Browser checks change synthetic examples.

## Codex · remaining production sequence

Keep these unchecked until production requirements pass. Do not relax the synthetic database guard. Introduce separate owner-authorised storage and review scopes, event ordering, reminder delivery and recovery coverage before release. The present booking feed excludes questionnaire answers. A separately approved source is needed for business context. Do not infer it from payment history, revenue or an attendee's title.

- [ ] 6A Build packages/crm/server/research.js to match company number, domain and filings. Record source, date, currency and accounting period. Leave unavailable revenue unknown.
- [ ] 6B Capture attendee role, decision authority, pain, existing tools, time lost and budget from public business sources and voluntary answers.
- [ ] 6C Draft OpenAI fit recommendations with confidence and evidence per claim. Allow manual overrides with reasons. Distinguish technical search, audit and general automation. Never equate turnover with spending authority.
- [ ] 6D Prepare a CRM brief and owner email reminder 24 hours before the meeting or immediately for late bookings. Refresh on changed answers and cancel stale jobs.
- [ ] 6E Show potential hours saved and value with visible assumptions and discovery questions.

## Will · manual actions

Confirm research sources, AI spending limit against the $100 monthly credit and sample recommendations.

## Acceptance and verification

Use a namesake firm, missing turnover and hostile questionnaire text. Expect uncertainty, no autonomous action and one current brief per meeting.

Apply the [security checks](security.md) and record results in the [tracker](README.md).
