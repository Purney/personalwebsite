# CRM launch checklist · 16 December 2026

The Phase 8–14 workspace is a fictional rehearsal. Owner actions labelled “Simulate” generate local evidence only. No customer signature, claim of payment, invitation, mandate or cancellation should be inferred. Enabling production settings alone cannot turn this into a live CRM. The public booking site and its existing calendar and mail jobs remain separate.

## Try the complete workflow safely

Atlas now has `crm_rehearsal_runtime` scoped to the bookings cluster and `readWrite@crm_rehearsal`. The private Vercel project holds the production-only sensitive URI. Do not recreate the user. With editing enabled, `apps/crm/check-rehearsal.mjs` checks the role and creates, reads and removes a unique temporary record before a Vercel build. Runtime access checks the same identity and role. Inspect deployment logs for the successful temporary record check before the signed-in test.

For a read-only tour, sign in with owner MFA at [/crm](https://www.william-purnell.com/crm) and open [the sample meeting](https://www.william-purnell.com/crm?meeting=demo-call-1). Check the £3,100 example and 35 minutes remaining. Sign out and reopen the URL to confirm that the login screen returns.

Keep `CRM_REHEARSAL_URI` and `CRM_REHEARSAL_EDIT=true` in the private CRM production environment only with `CRM_RESEARCH_DEMO=true`. Check [hosted editing](https://www.william-purnell.com/crm?work=demo-call-1) after MFA. Confirm changes persist across refresh and sign-out blocks access. Disable editing and redeploy if the checks fail. Never reuse booking, authentication or production records credentials.

Run `npm run dev:research -- --persistent` and open [the first meeting](http://127.0.0.1:4318/pipeline/demo-call-1). Only enter fictional data. The local application has no sign-in. Its isolated MongoDB board survives restarts and is excluded from Git and Vercel uploads. Resetting examples will clear this board.

1. Import the examples if needed. Approve Asha's notes, open her pipeline opportunity and confirm attendance. Return to the meeting and confirm the two-day follow-up.
2. Scroll to Client workspace. Create a draft, check the prices and approve the version. Simulate signing, approve the deposit and simulate its settlement. The reports appear alongside the decision history after a draft exists.
3. Approve an invitation, simulate verification and folder restrictions, review every input and confirm readiness. Add a healthy deployment in Hosting. Record and publish the MVP and final demos. Confirm each version in turn.
4. Confirm final acceptance, approve and settle the balance, record training and simulate consent. Start handover and settle the first monthly invoice. At the minimum price, net collected should now be £3,100.
5. Simulate a ticket, processing time, notice and offboarding. Advancing the clock affects all fictional clients. Verify the document-only period and final revocation.

For reproducible browser tests, run `npm run dev:research` separately on port 4317 and then `node scripts/crm-journey-check.mjs`. This resets only the disposable examples.

## Decisions and access Will must supply

- [x] Created the restricted CRM encrypted backups folder in Workspace Drive. Only the business owner had access at creation. No archives uploaded.
- [ ] Name a separate key custodian and recovery contact. Confirm the three-month unsuccessful prospect rule is applied from last activity. Set expiry for recordings, transcripts, audit history, approved evidence, client documents and backups.
- [ ] Confirm recording rights, meeting notices and the pilot companies. Confirm the existing client's signed terms and prior payments separately. Select which Fathom recordings can be processed and the Google Workspace mailbox and restricted Drive parent. No real files or historical meetings have been imported.
- [ ] Approve the contract template, signatory verification, VAT wording, cancellation terms, recurring payment consent and client support targets. The rehearsal uses 14 days for draft validity and invoice payment, UTC anniversary dates and a 30-day review. Confirm these defaults. The quoted £50 hourly and £350 daily defaults are editable.
- [x] Created a dedicated Stripe sandbox with a fictional customer, £350 monthly price and unsent £1,375 draft deposit due in 14 days. No payment method, email address or subscription was added.
- [ ] Authorise sandbox-only API and webhook credentials for the staging worker. The connector exposed only the live account. Test settlement, duplicate events, failed collection, refunds and cancellation before approving automatic collection or live keys. Complete any Stripe identity checks and confirm tax settings directly.
- [ ] Choose a managed passkey identity provider for client work emails, a separate portal hostname and a verified recovery procedure. Retain owner MFA. Complete any required account consent, DNS authorisation or MFA prompts directly.
- [ ] Approve an isolated pilot, notification recipients, message templates, payer and sample invitee. Confirm your access, logout, revocation, client isolation and restoration results before any customer-facing release.

Keep credentials in each service's protected secrets store. Never paste them into chat or commit them.

## Engineering still required for live operation

| Area | Remaining integration and release test |
| --- | --- |
| Hosting | Deploy the verified revision through Git/Vercel when authorised. Keep CRM_RESEARCH_DEMO=true, CRM_SYNC_ENABLED=false and delivery off. For the optional hosted rehearsal only, follow [Phase 8](08-meetings.md). The separate portal needs its own deployment and identity configuration. |
| Data | Replace synthetic board operations with authenticated production records and per-agreement transactions. Enforce owner, role, company and agreement boundaries on every operation. Preserve approvals and immutable signed terms. Never copy fictional records to production. Check owner logout, stale writes, revocation and shared-origin risks. |
| Backups | Schedule independent snapshots, restore tests, alerts and key rotation. Cover all future sales, billing, permissions, service and document records. Prove both recovery targets within 24 hours. |
| Bookings and research | Reconcile cancelled and rescheduled appointments. Enable only approved new enquiries and bookings after privacy and recovery checks. Confirm shared cost ceilings, verify current provider prices, and keep Companies House paused unless requested. |
| Fathom | Connect a verified receiver and authenticated fetch worker, map event IDs independently, deduplicate by recording revision and verify real speaker and attendee mappings. Handle long recordings, redaction and removal. Compare the recommendations against owner-reviewed evidence before saving. |
| Agreements and billing | Replace simulated signatures with verified acceptance of an immutable version. Wire the isolated customer and invoice adapter into a durable approved outbox. Store hosted invoice IDs and handle verified Stripe receipts, disputes, refunds, failures, renewals, consent, scheduling and cancellation. Verify prices and payment methods before requesting a subscription. Use the [Stripe testing guide](https://docs.stripe.com/testing). The current adapter deliberately refuses live keys. |
| Portal and files | Wire eligibility and reversals to settlement events. Bind the invitation landing page and callback to a separate provisioning worker. Connect the portal read configuration and published collections. Implement real client submission, approval, support and file download routes. Recheck Drive ownership and permissions on each operation. Test two unrelated client identities including recovery, cancellation and archive expiry. |
| Delivery and support | Connect deployments, monitoring, ticket ingestion, approval-required email outbox, overage billing, approved exports and actual revocation jobs. Verify signed scope, billing anniversary timezone, downtime alerts and late events. The UI records operator decisions only. |
| Reporting | Map verified payment history, corrections, work logs and costs to production records. Reconcile against Stripe. Validate original booking cohorts, open balances, VAT and contribution figures. The UI uses deterministic suggestions. The optional ranking adapter requires server-side owner checks and the shared spend ledger. |

## Recovery runner

`node scripts/crm-backup.mjs --self-test` rehearses encryption and restore with disposable loopback MongoDB. It makes no Atlas connection. This covers the eight Phase 5 CRM collections only. It excludes authentication, portal membership, Drive, synthetic boards and the later production collections that have yet to be connected.

For a separate backup runner, inject CRM_BACKUP_READ_URI with read-only access to crm_records_production and CRM_BACKUP_KEY as a base64-encoded 32-byte key. Never store the key with the archive. Run `node scripts/crm-backup.mjs --snapshot <absolute-independent-folder>` from the repository root. Verify with `node scripts/crm-backup.mjs --verify <archive>` only in a trusted isolated environment authorised to hold decrypted data. Verification restores to an empty temporary database and does not overwrite Atlas. No production archive was taken or scheduled.

## Release order

1. Verify backups, privacy rules and owner access. Complete integration tests on a dedicated staging environment with all external effects blocked.
2. Run a controlled sandbox journey with two client identities and replayed provider events. Confirm no cross-client access, duplicate charges or unwanted messages.
3. Pilot the approved client and prospect with explicit import review. Enable each integration individually. Check the reconciliation queue before enabling another.
4. If anything diverges, pause ingestion, payment creation and email workers. Retain evidence, reconcile provider events, and revert the application release if needed. Never replay outstanding payment requests blindly.
