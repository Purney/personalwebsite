# 6 · Lead intelligence

## Production workflow · 16 December 2026

This supersedes the synthetic boundary below for authorised, new website records. Will selected owner-entered evidence, deterministic recommendations, allowlisted questionnaire choices and generic owner reminders. Companies House, automated website fetching, paid models and client delivery remain off. Backups are deferred.

1. Open an opportunity at [the owner dashboard](https://www.william-purnell.com/crm) and choose **Open research and pricing**. Confirm the attendee and organisation. Company, website, profile and turnover references are your evidence. Use HTTPS URLs without tracking parameters. Enter a reporting period and source for turnover. Never infer spending authority from turnover.
2. Record the recurring problem, need, tools, buyer, budget and conditions. Save before making an offer decision. Blank owner fields fall back to original structured questionnaire values. The website queues only known choices and bounded numbers after a successful preparation email. The receiver filters them again. Custom text, filenames, example paths and links stay outside the structured feed. No historical answers are imported.
3. Use the questionnaire estimate or enter all five workload figures. Check the service and capacity assumptions. The default service reflects the enquiry when evidence is insufficient. The recommendation is indicative. A change of scope drops unrelated capacity figures. Record each decision with a reason. A changed revision, research correction or new qualification requires fresh review. This never sends a quote or triggers payment.
4. For confirmed future calls, the notification worker checks for reminders every five minutes. A short-notice appointment gets an immediate attempt after ingestion. Reminders go only to the configured business owner with a private sign-in link. Cancellation suppresses pending reminders. Rescheduling replaces the due date. A claim with uncertain delivery is flagged for manual reconciliation. Check Mailgun before retrying. Pausing owner alerts pauses reminders too.
5. Research, the structured answers and decision history belong to the opportunity. Include them in the existing manual retention review. No erasure action or extra database permissions have been added.

The implementation uses `packages/crm/server/live-research.js`, `lib/scheduling/qualification.js` and `apps/crm/app/live-brief.js`. Test the complete signed intake and owner route against disposable records with `npm test -- packages/crm/server/phase5.test.js`. Verify the first natural production submission in the owner account. Do not populate the live system with test leads.

Prepare an evidence-backed call brief from 5D–E and an approved processing policy.

## Synthetic implementation boundary

Will approved Companies House, company websites and publicly available professional profiles on 15 December 2026. The CRM OpenAI ceiling is USD 20 per month. Keep booking and enquiry sync disabled. No live lead data or outbound mail in the rehearsal.

The [provider setup guide](06-provider-setup.md) covers credentials, the shared spend ledger and activation gates. Companies House is paused. The preview uses reviewed fictional websites and profiles without registry access. It replays three verified OpenAI results offline. A changed set of input categories or an unmatched lead uses local rules.

Build an isolated local rehearsal with fictional records before connecting 5E. Keep booking synchronisation, real research, model calls and delivery off. Use the existing workflow calculator. Put evidence matching and fit in packages/crm/server/research.js, lifecycle logic in research-briefs.js, examples and presentation in apps/crm/preview and the loopback launcher in scripts/research-preview.mjs. Test missing and conflicting information, structured recommendations, revisions, cancellation, owner decisions and reminders with Vitest and disposable MongoDB. Verify the preview with no production credentials.

## Rehearsal · 15 December 2026

Run `npm run dev:research` from the repository root and open [the local preview](http://127.0.0.1:4317). Use fictional information only. The loopback server has no owner authentication. It uses a disposable MongoDB replica set and a fixed UK clock of 15 December 2026 at 10am. Closing the process discards its data. It does not connect to booking, email, research or AI services. The MongoDB test binary must be available to the development machine.

| Example | What to check |
| --- | --- |
| Asha Bell | Two firms have the same name. Identity and turnover remain unverified. At 24 team searches a week, reducing each from 15 to 7 minutes over 46 weeks gives 147.2 hours of potential capacity, valued at £6,624 at £45/hour. Approval sits with both partners. |
| Sam Reed | Turnover and workload are unknown. Compare bottlenecks in an audit. The call falls within 24 hours so the owner reminder is drafted immediately. |
| Ellis Shaw | Repeated rekeying suggests a specific workflow. Finance still needs to approve recurring spend. |
| Jo Grey | No reliable company match. Ignore instructions inside the fictional response. Leave turnover unknown and start with discovery. |

On Asha’s brief, select **Preview 24-hour reminder** to simulate the due time. Try changing an offer with a reason. Update the answers and confirm the old decision is visible in the history but requires fresh review. Move or cancel the call to replace or withdraw the reminder. Reset returns to the original scenario while keeping decision history for this process. A reminder is a draft in the rehearsal. There is no clock-driven production worker.

## Combined qualification and owner review · 15 December 2026

Will chose structured questionnaire choices and owner research together. In Asha’s brief open **Edit research and corrections**, choose a different primary need, add a fictional note and save. Compare the differences with **Original questionnaire choices**. Clear an entry to return to the guest value. **Update answers** simulates a new guest response. Moving the call keeps corrections, cancellation removes the active brief and reset restores the sample.

The [field filter](../../packages/crm/server/research-context.js) uses the existing question definitions. The [sample adapter](../../apps/crm/preview/questionnaires.js) supplies fictional answers only. No booking handler, outbox or deployed receiver changed.

| Route | Proposed structured inputs | Capacity over 46 weeks |
| --- | --- | --- |
| Drawing search | Storage, format, consistency, impact, benefit, budget band, standard drawing fields with source locations and description sources | Weekly team searches × (current minutes − target minutes) ÷ 60 × 46 |
| Architecture audit | Standard priorities and tools, practice size, impact, outcome, timing and funding status | Target weekly hours recovered × 46, bounded by current workload |
| Automation | Standard steps and tools, industry, impact, outcome, timing and funding status | Weekly runs × minutes recovered per run ÷ 60 × 46 |

Hourly staff cost is optional. Missing cost leaves monetary value unknown. Funding status alone never identifies the decision maker. Skip custom labels, paths, filenames, links and free text. Owner role, authority, budget, tools, problem, primary need and private notes are separate from guest selections. Notes are excluded from model input and reminder drafts. A changed brief needs fresh review.

## Codex · synthetic work complete

- [x] Match supplied domain and company number against synthetic candidates. Keep dated filing evidence separate from reported authority and budget.
- [x] Generate local recommendations and call questions. Validate three synthetic API results with only controlled need, evidence and question labels. Reject unverifiable outputs and use local rules on failure.
- [x] Record reasoned decisions by revision. Keep one current document per fictional meeting, with a due time 24 hours before start or immediately for short notice.
- [x] Reuse the workflow calculator. Leave incomplete estimates unknown. Check the [test scenarios](../../packages/crm/server/research.test.js) and run `node scripts/research-browser-check.mjs` against a fresh preview with Chrome installed. Browser checks change synthetic examples.
- [x] Validate reviewed websites, professional profiles, registry identity and accounts references in research-sources.js. Show sources in the preview.
- [x] Use atomic USD 20 monthly reservations and constrained drafts with fallback in research-ai.js. Only let a validated suggestion reorder existing discovery questions.
- [x] Process due reminder drafts with a bounded worker. Claim a revision before enrichment so competing workers do not repeat charges. Ignore late results after cancellation. See [integration tests](../../packages/crm/server/research-integrations.test.js).

## Owner reminder and retention decisions · 15 December 2026

Will approved a limited summary. [Owner draft](../../packages/crm/server/research-reminder.js) renders the company, UK meeting time, latest service, two or three suggested topics and the private CRM link. Preview it on Asha's example, then override the service. A short-notice example has an immediate draft. No delivery or scheduling service is connected. Keep the subject generic. Omit attendee, budget, notes, original answers, decision reasons and model prose. Company labels outside the conservative character set fall back to a CRM lookup.

Will extended the three-month rule to research and questionnaire evidence, private notes and decision history. [Retention rehearsal](../../packages/crm/server/research-retention.js) uses a separate disposable lifecycle fixture. Calculate from the latest real activity across all resolved links, using UTC calendar months with end-of-month clamping. Recheck the preview version, links, paid status, outcomes and activity inside a transaction. Replace expired documents with identifier-only erasure markers to suppress replay. Do not infer loss from cancellation. No deletion endpoint is exposed to the dashboard.

For production, establish authoritative activity and outcome updates, a unique contact-to-opportunity mapping, an independently protected suppression record for restores and a separate erasure role. Rehearse restoring an old backup and removing previously erased data before any access or delivery. The synthetic test assumes a trusted complete list of linked records.

## Offer and price guidance · 15 December 2026

Will confirmed the hosted examples work after the routing fix. The [internal guide](../../packages/crm/server/offers.js) adds minimum and suggested fees to the selected service. Recalculate when the owner changes the recommendation. Keep all prices in integer pence, with a dated version. The guide has no access to payment collection, contracts, external providers or client records.

- For Technical Document Search and Workflow Automation, Will selected a combined target of 20% of annual capacity value. Suggested setup is the greater of £2,750 and 20% of annual value minus £4,200. Keep monthly service at £350 from handover. Round to the penny and split setup equally, allocating any odd penny to the final payment. At £34,750 annual value the two rules coincide. When value is unknown, show the minimum and ask for evidence.
- Asha’s £6,624 capacity estimate gives a £1,324.80 target. Minimum pricing totals £6,950 so check other benefits. Ellis’s fictional 150 runs per week × 10 minutes saved × 46 weeks at £40/hour yields £46,000 annual value. Suggest £5,000 setup and £350 per month, £9,200 combined. This exceeds the reported £3,500 implementation budget. Discuss scope and approval before quoting. Capacity cannot establish budget or guarantee savings.
- For architecture audits, show the £1,495 entry fee. Compare Essential Audit, Discovery Sprint and Validation Programme against the scope in the [published catalogue](../../data/architectureAuditOffers.js). Do not apply implementation or subscription terms to audits. Flag excessive workflow counts for review. Offer direct search as an alternative when finding drawings is among the selected tasks.
- Keep unqualified prospects on discovery. Exclude pricing from reminder copy and provider requests. Never infer a premium from turnover, seniority or private text. Confirm estimated value, scope and VAT before issue. Phase 9 will snapshot approved terms separately.

## Codex · remaining production sequence

Keep these unchecked until production requirements pass. Do not relax the synthetic database guard. Introduce separate owner-authorised storage and review scopes, event ordering, reminder delivery and recovery coverage before release. The present booking feed excludes questionnaire answers. Apply the approved field filter at the booking boundary before any future transfer. Validate again in the receiver. Store guest revisions separately from owner edits and audit who changed which fields without copying note text into logs. Test stale edits, erasure and restore before activation.

- [ ] 6A Build packages/crm/server/research.js to match company number, domain and filings. Record source, date, currency and accounting period. Leave unavailable revenue unknown.
- [ ] 6B Capture attendee role, decision authority, pain, existing tools, time lost and budget from public business sources and voluntary answers.
- [ ] 6C Draft OpenAI fit recommendations with confidence and evidence per claim. Allow manual overrides with reasons. Distinguish technical search, audit and general automation. Never equate turnover with spending authority.
- [ ] 6D Prepare a CRM brief and owner email reminder 24 hours before the meeting or immediately for late bookings. Refresh on changed answers and cancel stale jobs.
- [ ] 6E Show potential hours saved and value with visible assumptions and discovery questions.

## Will · manual actions

Will confirmed the [read-only hosted rehearsal](06-vercel.md). Verify logout and review the table and [draft privacy wording](05-privacy.md) before live use. Backup storage and key custody remain deferred. Keep live sync, delivery and Companies House off.

## Acceptance and verification

Use a namesake firm, missing turnover and hostile questionnaire text. Expect uncertainty, no autonomous action and one current brief per meeting.

Apply the [security checks](security.md) and record results in the [tracker](README.md).
