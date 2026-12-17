# 9 · Agreements and Stripe

## Owner workflow · 17 December 2026

**Sandbox configuration · 17 December** — William Purnell CRM sandbox has a dedicated two-permission key (Customers and Invoices write) and an active five-event destination. The private Vercel project holds both sensitive variables. A duplicate fictional £1,375 draft generated a signed invoice.created event. The deployed receiver retrieved the invoice and stored one matching hashed receipt with paidInFull false. An unsigned request returned 400. No invoice sent. Finalisation, failure, settlement, refunds, disputes and recurring billing still need provider tests. The sandbox cannot grant real access.

1. Open a new synced booking in [the CRM](https://www.william-purnell.com/crm). Verify the attendee, confirm attendance and review discovery. If no Fathom recording was approved, check the original call notes yourself.
2. Review workload and pricing in the brief. Record the implementation offer decision after confirming attendance. A separate audit needs its existing payment schedule.
3. Open **Prepare a quote**. Agree the legal customer, outcome, delivery dependencies, scope, client inputs, exclusions, acceptance tests and support response target. Check the editable prices. Review the discovery requirements and save.
4. Compare the exact setup, deposit, balance, monthly fee and total. The 14-day acceptance window currently starts at version creation. Save a fresh version before eventual issue if necessary. Approve internally. This cannot send an envelope or invoice. Any revision clears approval. Changes to booking, discovery, research or pipeline can require a fresh review.
5. Preserve the original terms for existing clients. The September example informed the outcome, requirements, exclusions, service and dependencies sections only. No customer data from that document was imported. Keep quote versions in scope for manual prospect removal.

New quotes use no VAT, £2,750 minimum build and £350 minimum monthly. Setup defaults to 20% of estimated annual value less 12 months of service, subject to the floor. Extra work starts at £50/hour or £350/day. Client data stays with the client and software IP with William Purnell Ltd. A 50% deposit follows signature, with any odd penny in the pre-handover balance. Invoices have 14-day terms. Monthly service starts at handover with authorisation.

### DocuSign setup

- **Will** — Create a [developer account](https://developers.docusign.com/) and sign in to the demo environment. Use Apps and Keys to create a demo integration for the CRM. Keep credentials out of chat and Git. No production subscription or envelope is needed to start. Confirm the supplier entity and review the final contract wording, including use rights, termination, data handling, acceptance and recurring authorisation. The example is a quotation, not approval of a new contract.
- **Template** — Create a demo template with one signer role named `Client`, a required signature and date, and locked text fields. Use these exact data labels, allowing multiline text for scope and requirements. Test long entries for clipping before use.

  `customer, offer, outcome, target, scope, inputs, exclusions, acceptance, response, setup, monthly, deposit, balance, hourly, daily, support, overage, tax, payment, serviceStart, ownership, invoiceDays, noticeMonths, expires, version, fingerprint`

- **Codex after account setup** — Wire the [authorization code flow](https://developers.docusign.com/platform/auth/authcode/) to owner MFA and the verified demo account. Register the implemented callback, store credentials privately and validate the template and intended signatory against the approved customer. `packages/crm/server/docusign.js` currently prepares an unsent [draft envelope](https://developers.docusign.com/docs/esign-rest-api/v2/reference/envelopes/envelopes/create/) payload only. Test with a fictional signer. Verify document content, identity, completion evidence, expiry and voiding old envelopes before enabling signature capture. A CRM approval alone is never evidence of signature.

### Stripe sandbox and release

The private webhook is `https://william-purnell-crm.vercel.app/api/stripe-sandbox`. Use only the William Purnell CRM sandbox, a dedicated restricted test key in `CRM_STRIPE_SANDBOX_KEY` and its own [webhook signing secret](https://docs.stripe.com/webhooks) in `CRM_STRIPE_SANDBOX_WEBHOOK`. Both are sensitive variables in the private CRM project only. No live key is accepted. Subscribe to invoice.created, invoice.finalized, invoice.payment_failed, invoice.paid and invoice.voided as account events.

The endpoint is disabled without both credentials. It checks signed test events and reads back a £1,375 GBP invoice. It stores an event hash, object hash, time, type and full-payment indicator under a separate preference key. No lead lookup, payment entitlement, email or invitation. Verify duplicate and partial payments and exercise refunds and disputes separately. Before live use implement an approved invoice queue, bind verified signature, customer, currency and exact amount, reconcile settlements and reversals, and require a separate live decision.

## Implementation checkpoint · fictional workspace

Editable terms, supersession, signature rehearsal, split invoices, refunds and the sandbox-only Stripe adapter passed scoped lint and three commercial tests including signed fixtures. No Stripe account was modified. The 14-day validity and invoice due date are example defaults. Legal wording, signer verification and real provider reconciliation remain release gates.

Turn confirmed requirements into a signed and paid agreement. Depends on 5D and reviewed discovery notes.

## Codex implementation sequence

- [ ] 9A Use the [Phase 6 internal pricing rules](06-research.md) in packages/crm/server/offers.js as a starting point for new implementation drafts. Technical Document Search and Workflow Automation start at £2,750 plus £350 monthly. Target 20% of estimated annual value for setup plus 12 months combined. Allow offer edits before issue, snapshot the approved version and preserve existing client terms. Keep data/architectureAuditOffers.js audit schedules separate.
- [ ] 9B Draft scope, exclusions, prerequisites, acceptance, support, rates, tax status, expiry and payment stages. Default implementation split 50% deposit and 50% before handover. Store integer pence.
- [ ] 9C Lock the exact approved version, capture signer identity, timestamp and document hash. Superseded links cannot accept.
- [ ] 9D After signature and payment-request approval, create or reuse a Stripe customer and hosted deposit invoice. Store provider IDs only. Verify signed events, customer, agreement, currency, amount and settlement before eligibility.
- [ ] 9E Reconcile invoices, payments, disputes, refunds and failures. Flag reversals for review. No automatic invitation.
- [ ] 9F Require fresh approval on edited quotes, emails or payment requests. Record decisions and idempotency keys.

## Will · manual actions

Confirm non-VAT status, minimums, client rates and terms before issue. Configure sandbox and verify signature and payment workflows.

## Acceptance and verification

At minimum price collect £1,375 twice and defer £350 monthly until handover. Test forged, duplicate, late and partial payment events. Repricing must leave signed clients unchanged. See [Stripe hosted invoices](https://docs.stripe.com/invoicing/hosted-invoice-page).

Apply the [security checks](security.md) and record results in the [tracker](README.md).
