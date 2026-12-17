# 15 · Will’s manual steps

Use this list for decisions, sign-ins and approvals that require you personally. Tick each item only after completing it. Integration code, reconciliation, deployment and technical tests remain Codex work in the linked phases. Backups are deferred.

## 1 · Agreements

- [ ] Create a free [DocuSign developer account](https://developers.docusign.com/) using your business email. Complete verification and sign in to the demo environment. Tell Codex when the account is open. Keep passwords, one-time codes and keys out of chat.
- [ ] Confirm the legal supplier name, company number, registered address and authorised signatory. Review the [Phase 9 commercial schedule](09-commercial.md) against your current agreement. Confirm client use rights during and after service, cancellation and export provisions, data handling, acceptance, payment authorisation and remedies for late payment. Existing signed terms remain unchanged.
- [ ] Choose a test signer you control. Review the demo document, including the largest scope text and all monetary amounts. Approve the exact template before any live send. Confirm any paid DocuSign plan separately.

## 2 · Payments

- [x] Authorise only Customers and Invoices write in the dedicated Stripe sandbox. No live access granted.
- [ ] Review a fictional deposit, balance and monthly collection in the sandbox when available. Confirm how failed payments, refunds and disputes should affect service. No automated suspension is assumed.
- [ ] Before switching on real payments, complete any Stripe business verification, confirm the payout account privately and review the no-VAT wording. Decide whether to authorise a separate live connection and its precise permissions. Never paste keys here.
- [ ] For each client, approve the invoice recipient and request separately. Verify the signed version and deposit before inviting anyone. Confirm final payment and the client’s recurring payment authorisation before handover.

## 3 · Client identity and files

- [ ] Choose a portal address and managed identity provider supporting work email, passkeys and verified recovery. Confirm who can approve recovery if you are unavailable. No Google account should be required of clients.
- [ ] Identify a private Google Workspace parent for client folders. Approve the dedicated app consent when prompted. Do not share a common folder with clients.
- [ ] Choose two controlled test identities from different organisations. Check the intended milestone and file visibility, recovery and logout experience when the portal is ready. Approve the first invitation separately.
- [ ] Select the existing client and prospect to migrate, their exact records and agreed document locations. Confirm legacy prices, IP rights, dates and current payments individually. Do not upload client records into chat.

## 4 · Service and communication

- [ ] Choose the support inbox or label and decide whether to authorise scoped mailbox access. Until then, enter short ticket summaries manually. Confirm each agreement’s response target and working hours.
- [ ] Identify each implementation’s hosting project, safe health-check address and escalation recipient. Confirm whether demo or change approval must be recorded by the client.
- [ ] Confirm the owner’s weekly delivery capacity and the reserve for support. Decide whether analytics should ever send approved categories to OpenAI. Local reporting is available without it.
- [ ] Review the client privacy notice, retention schedule and service exit process. Confirm who checks data export, billing cancellation, the 60-day documents window and final access removal.

## 5 · First genuine pilot

- [ ] Open [the owner CRM](https://www.william-purnell.com/crm) and verify the first authorised booking, questionnaire, reminder and follow-up review. Approve one matching Fathom recording only with permission. Review its notes before saving.
- [ ] Check the private quote for that opportunity. Approve only the intended version. Authorise any client-facing communication separately.
- [ ] Compare [business overview](https://www.william-purnell.com/crm?report=overview) with your actual appointments and active service agreements. Verify alert recipients, service dates and costs. Record sign-off or issues in the tracker before widening rollout.
