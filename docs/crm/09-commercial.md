# 9 · Agreements and Stripe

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
