# 15 · Will’s manual steps

Use this list for decisions, sign-ins and approvals that require you personally. Tick each item only after completing it. Integration code, reconciliation, deployment and technical tests remain Codex work in the linked phases. Backups are deferred.

## 1 · Agreements

- [x] Use manual signing. No signing service account or provider credentials are needed.
- [ ] Confirm the legal supplier name, company number, registered address and authorised signatory. Review the [Phase 9 commercial schedule](09-commercial.md) against your current agreement. Confirm client use rights during and after service, cancellation and export provisions, data handling, acceptance, payment authorisation and remedies for late payment. Existing signed terms remain unchanged.
- [ ] For each new quote, review the approved PDF with browser headers and footers off. Arrange signatures separately. Compare the returned schedule with the exact approved version, check authority and keep the signed original privately. Follow [the manual signing steps](09-commercial.md#collect-signatures-manually) before the quote expires and before marking won.

## 2 · Payments

**17 December 2026 · Subscription simulation** — A fictional Stripe test-clock customer with no email paid £350 on 17 December and renewed for £350 on simulated 17 January. The subscription was cancelled immediately on simulated 18 January without refund. Stripe showed two successful payments and a cancelled subscription. On e8f4583 the sandbox listener verified both original invoice.paid replays. Atlas showed one subscription hash and two distinct payment hashes for subscription_create and subscription_cycle. Cancellation and service access are still manual. Live billing remains off.

**17 December 2026** — Stripe declined the £1,375 test payment and accepted the retry. The paid delivery and manual replay both returned 204 and Atlas retained one paid receipt. Stripe then confirmed a partial £1 refund and a £1,374 refund of the remainder. These predate the reversal listener. The historical paid receipt is not entitlement evidence. No live charge, receipt email or client invitation. The subsequent [sandbox dispute replay](09-commercial.md) stored both events for review. Follow-up checks passed for voiding, an open dispute through closure and the £1,375 balance. See [provider evidence](09-commercial.md).

- [x] Authorise only Customers and Invoices write in the dedicated Stripe sandbox. No live access granted.
- [ ] Review a fictional deposit, balance and monthly collection in the sandbox when available. Confirm how failed payments, refunds and disputes should affect service. No automated suspension is assumed.
- [ ] Before switching on real payments, complete any Stripe business verification, confirm the payout account privately and review the no-VAT wording. Decide whether to authorise a separate live connection and its precise permissions. Never paste keys here.
- [ ] For each client, approve the invoice recipient and request separately. Verify the signed version and deposit before inviting anyone. Confirm final payment and the client’s recurring payment authorisation before handover.

## 3 · Client identity and files

**EU pilot** — Auth0 verified the approved test address. The setup email request was acknowledged. Complete the supervised device test at [the owner check](https://www.william-purnell.com/crm/auth/passkey) after signing in at /crm. Disable progressive enrolment in the test directory immediately after the first passkey is created. Remove the temporary callback and PORTAL_TEST_PIN when testing ends. The US development tenant was deleted with owner confirmation. The replacement EU development app uses the exact www callback and logout URLs. The database has public sign-ups disabled. Verify the [login rule](05b-client-access.md), invitation provisioning, recovery and two isolated identities before opening access. The existing private CRM project verified both restricted Atlas roles and built the portal indexes. Public routing and invitations remain off.

- [x] Use william-purnell.com/portal. The bare domain redirects to www and the path currently returns 404. No DNS change needed for the address check. Do not invite clients yet.
- [ ] Confirm who can approve recovery if you are unavailable. No Google account should be required of clients.
- [x] Created **CRM Client Files** in the business Drive. Verified owner-only access. No customer files moved.
- [ ] Create a separate restricted subfolder for each approved client. Check access before storing signed documents. Never share the parent. Dedicated app consent is only needed for future automation.
- [ ] Choose two controlled test identities from different organisations. Check the intended milestone and file visibility, recovery and logout experience when the portal is ready. Approve the first invitation separately.
- [ ] Select the existing client and prospect to migrate, their exact records and agreed document locations. Confirm legacy prices, IP rights, dates and current payments individually. Do not upload client records into chat.

## 4 · Service and communication

- [x] Created and verified the **CRM Support** label in the business mailbox. No filters, message changes or CRM mailbox access.
- [ ] Apply the label manually to incoming support mail and record a short ticket summary in the project. Confirm each agreement’s response target and working hours.
- [ ] Identify each implementation’s hosting project, safe health-check address and escalation recipient. Confirm whether demo or change approval must be recorded by the client.
- **Deferred** — Weekly delivery hours and support reserve remain unset. Keep reporting local.
- [ ] Review the client privacy notice, retention schedule and service exit process. Confirm who checks data export, billing cancellation, the 60-day documents window and final access removal.

## 5 · Engineering before wider rollout

Codex still needs to bind verified settlements and reversals to approved agreements, implement approved payment requests and reconcile recurring payments. The portal needs isolated authentication, reliable recovery, access checks for two unrelated clients and explicit publication of selected documents. Drive and mail automation remain disconnected. Entering a signature never collects money or opens access.

## 6 · First genuine pilot

17 December 2026 · The read-only production check found zero confirmed bookings, enquiries or quotes and the owner email preference enabled. The local suite passed all 219 tests in 30 files, scoped lint and both production builds passed. A real end-to-end sign-off still needs an eligible booking.

- [ ] Open [the owner CRM](https://www.william-purnell.com/crm) and verify the first authorised booking, questionnaire, reminder and follow-up review. Approve one matching Fathom recording only with permission. Review its notes before saving.
- [ ] Mark the attended opportunity qualified and then proposed when appropriate. Review the current offer decision in the brief and check the private quote for that opportunity. Approve only the intended version. Authorise any client-facing communication separately.
- [ ] Compare [business overview](https://www.william-purnell.com/crm?report=overview) with your actual appointments and active service agreements. Verify alert recipients, service dates and costs. Record sign-off or issues in the tracker before widening rollout.
