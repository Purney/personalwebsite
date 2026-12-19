# 12 · Handover and subscriptions

Production handover checks the signed version, agreement, exact deposit, balance and monthly receipts again inside the project transaction. Complete client-authorised Checkout before recording the handover. Unmatched reversals block release for review. A private copyable handover summary and testimonial request are separate from recording permission. No automatic client messages.

**Owner workflow** — Match the latest demo reference to the healthy build and resolve blocking tasks. Record external final acceptance, then verify balance, payment authority and subscription externally. Record training and support arrangements at actual handover. A 30-day review appears on the project. No invoice, debit, subscription or testimonial is sent.

## Implementation checkpoint · fictional workspace

Scoped lint and six tests passed. The owner rehearsal supports final sign-off, separate balance approval, training, recurring consent, monthly invoices, failure review and testimonials. Test-mode subscription requests were mocked. No live mandates or billing. Dates use UTC with month-end clamping and an example 30-day review.

Use 11E acceptance and the signed payment schedule.

## Codex implementation sequence

- [ ] 12A Resolve blocking items and record final demo acceptance.
- [ ] 12B Generate the approved remaining Stripe invoice. Verify settlement before handover.
- [ ] 12C Record training, handover time, setup and support contacts in apps/crm/app/handover.
- [ ] 12D Verify client authorisation for automatic payment. Start the required monthly subscription at handover exactly once in packages/crm/server/billing.js. No minimum term.
- [ ] 12E Reconcile recurring invoice events, flag failed payments and draft recovery messages. Require review before service changes.
- [ ] 12F Schedule a review and draft a testimonial request. Track explicit publication permission separately.

## Will · manual actions

Confirm handover time, balance, recurring consent and any published testimonial.

## Acceptance and verification

Simulate missing consent, unpaid balance, duplicate handover and failed renewal in Stripe sandbox. Verify one subscription, correct price and no premature collection. See [Stripe recurring events](https://docs.stripe.com/billing/subscriptions/webhooks).

Apply the [security checks](security.md) and record results in the [tracker](README.md).
