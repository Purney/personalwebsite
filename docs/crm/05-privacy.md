# Phase 5 · record handling before activation

## Active scope · 16 December 2026

This update supersedes the earlier draft release decisions below. The published notice covers the limited website feed only. New direct bookings and enquiries are enabled. No historical import or transfer of preparation answers is enabled. Will deferred backups and agreed to interim manual review. The live dashboard recalculates review dates when opened. It does not run an erasure job.

1. In [Prospect retention](https://www.william-purnell.com/crm#retention), check all opportunities for the contact. Use **Record contact now** only after a real interaction outside the website. New website events update activity when first processed. Receipt delays may shift review dates, so verify dates against correspondence. Owner classification, reading alerts and duplicate delivery do not extend the period.
2. Mark paying clients promptly. If any linked opportunity is a paying client, the whole contact is protected. Resolve ambiguous matches separately. No-show or cancellation alone does not close a prospect. Mark each genuinely unsuccessful opportunity. A new website update reopens the affected unsuccessful opportunity.
3. Review due contacts monthly and check upcoming expiry dates in advance. Review dates use three calendar months in UTC, clamped to the final day of the month and displayed in UK time. Check correspondence, changed addresses, other opportunities, billing and unresolved identities before removal. A review date is not permission to delete.
4. Arrange manual erasure with a separate administrator. Recheck dependencies, pending source events, shared company links, inbox, audit and matching data. Keep only minimal non-identifying evidence to prevent reimport and confirm removal. Never grant delete privileges to the dashboard. Keep email and calendar handling separate.

## Will's decisions · 15 December 2026

- Include future direct website bookings and contact enquiries once recovery and privacy checks are complete. Leave both switches off until then.
- Keep unsuccessful prospects’ CRM contact details, questionnaire evidence, research notes and decision history for three calendar months after last activity. Paying clients are excluded.
- Decide the encrypted backup destination later. Do not schedule recurring mail on the strength of the one-off test.

## Draft website wording for review

When you contact me or book a call directly, I keep a private record of your name, email address, company if supplied, service of interest and relevant appointment dates and changes. I use it to respond, prepare for the call and follow up on your request. I also record whether you completed the optional questionnaire. Your message, preparation answers and meeting links stay out of this record.

I use MongoDB Atlas to store these records and Vercel to run the service. If we decide not to work together, I remove your prospect contact details from the CRM three months after our last activity. Paying client records are handled separately. The scheduling database, calendar and email have separate retention arrangements. You can contact me to ask for a copy, correction or deletion.

## Phase 6 alternative wording for review only

The earlier draft describes the limited Phase 5 feed. Replace its questionnaire exclusion before enabling structured qualification. Neither draft changes the published site.

If you complete the optional questionnaire, I use selected answers to tailor the call. These can include your workflow, tools, goals, budget range, approval process, timing and workload estimates. For drawing search, I can also use the file format and where drawing details and descriptions are kept. I keep these choices alongside my research notes and relevant information from company websites and public professional profiles. Your custom paths, free-text answers and meeting links stay out of this automated transfer.

I may use OpenAI to help prioritise questions for our conversation. It receives predefined categories about the task, available evidence and possible questions. I keep names, contact details, notes and individual answers out of these requests. I review suggestions and make decisions myself.

If we decide not to work together, I remove your questionnaire evidence, research notes and decision history from the CRM along with your prospect contact details three months after our last activity.

Before activation, cover these records in deletion and restore tests and reconcile this text with the booking form, email handling and actual providers. The research rehearsal only removes temporary fictional records. Copies in email and backups require separate policies.

## Codex · required before activation

1. Reconcile the draft with app/privacy/page.js and existing form notices. Keep the existing 30-day booking retention and separate email and calendar disclosures. Do not describe the new feed as active until release.
2. Make the outcome explicit in the pipeline. A cancellation, no-show or missed reminder alone does not establish an unsuccessful prospect. Record actual last activity separately from delivery retries, inbox reads, internal reminders and backup times. Use three calendar months, clamping end-of-month dates. Flag unclassified records for owner review.
3. Preview eligible records before erasure. Check linked opportunities, duplicate contacts, paying-client status and unresolved matches before removing personal data. Recheck at execution to protect a recently reactivated prospect. Keep erasure permissions separate from the dashboard. Review related company data, matching keys, inbox entries, backup copies and event references. Prevent replay and restoration from recreating deleted data.
4. Test month ends, rebooking, shared companies, conflicting matches, mixed paid and unsuccessful opportunities, changed email addresses and recovery after deletion. Record counts without identifiers. No deletion job is active.
5. Run the [recovery rehearsal](05-operations.md) against the chosen backup store with a separate read-only export role. Do not expand the runtime role to read audit history.

## Will · outstanding decisions

Choose independent backup storage and key custody. Review the proposed wording, processing purposes, lawful basis, providers and separate retention for paying clients and backup copies before launch. Confirm alert cadence and authorise recurring notifications separately.
