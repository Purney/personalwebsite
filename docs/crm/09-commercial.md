# 9 · Agreements and Stripe

## Live billing · 18 December 2026

William approved restricted live access for William Purnell Ltd, reviewed draft invoices and individually approved monthly Checkout links. Never send a link, charge a card, change access or sign an agreement on the owner's behalf from this flow. Backups remain deferred.

### Production checkpoint · 19 December 2026

- The private CRM runs `1402a9a` with live receipt handling enabled. Vercel stores the restricted key and webhook signing secret as sensitive production variables. Stripe lists `wp-crm-live-billing` as active with the nine events below and snapshot version `2026-12-16.endive`.
- Both live and sandbox endpoints rejected unsigned requests with HTTP 400. Stripe showed zero failed deliveries. A signed live delivery remains unverified. The 11 commercial and Stripe tests passed with simulated responses.
- Stripe returned HTTP 403 for `GET /v1/account`. Adding v1 Accounts Read alone fixed the check. [Business overview](https://www.william-purnell.com/crm?report=overview) confirmed “William Purnell Ltd account verified.” before and after enabling owner-approved draft invoices and monthly Checkout in CRM production. The final deployment passed both unsigned webhook checks. No live invoice, subscription or Checkout session was created.
- The approved [Software Hosting & Maintenance](https://dashboard.stripe.com/acct_1P45sgCLXFtDKPdP/products/prod_Vq2AsgjeBcTFWQ) product has a verified £350 GBP monthly catalogue price. No customer was enrolled.

### Client-specific fees

1. Review the annual value estimate in the call brief. The standard option targets 20% for setup and 12 months combined, with minimums of £2,750 and £350 per month. Where possible a second option moves half the surplus above those minimums into service, rounding the monthly increase down to whole pounds. This keeps the first-year total constant and increases the cost in later years. Review ongoing workload and hosting costs before choosing.
2. Edit Implementation and Monthly service in the private quote. Save a revision and check the first-year total before approval. Signing locks that version. No recommendation changes an existing agreement.
3. At handover, the new Checkout flow uses the signed amount. £350 uses the verified catalogue price. Other fees use Stripe [inline pricing](https://docs.stripe.com/products-prices/manage-prices#inline-pricing) against the same product. The CRM checks the returned price and stores its ID for reconciliation. No catalogue write permission was added. Custom Checkout has been tested with simulated responses only.

### Deployment and verification

1. Use only the private CRM project, production environment. Configure a restricted live key as sensitive `CRM_STRIPE_LIVE_KEY`. Accounts (v1, `connected_account_read`), Customers, Charges and Refunds, Payment Disputes, Prices and Subscriptions need read access. Invoices and Checkout Sessions need write. Confirm the key can retrieve the current account. Do not use full-access keys.
2. Register the account's own snapshot events at `https://william-purnell-crm.vercel.app/api/stripe-live`. Use `invoice.finalized`, `invoice.payment_failed`, `invoice.paid`, `invoice.voided`, `invoice.marked_uncollectible`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed` and `checkout.session.completed`. Store its distinct signing secret in sensitive `CRM_STRIPE_LIVE_WEBHOOK`. Never reuse the sandbox destination.
3. Set `CRM_STRIPE_LIVE_ENABLED=true` and redeploy. Check the account confirmation under Business overview, unsigned webhook rejection (400) and the separate sandbox endpoint. Missing configuration returns 404. Only enable `CRM_STRIPE_LIVE_INVOICES=true` and `CRM_STRIPE_LIVE_CHECKOUT=true` for approved actions. Redeploy after changes. Turn off these last two flags to stop new drafts and Checkout sessions while keeping receipts active. Existing Stripe sessions, drafts and subscriptions remain in Stripe.

### First client

- Record and verify the manual signature and mark the sale won. Use an existing Stripe customer whose name exactly matches the signed contracting party and whose email matches the CRM contact. Check the Stripe account's supplier details, tax treatment, payment instructions and client terms before sending anything.
- Open the signed quote before starting the project. Approve the deposit. Review the draft in Stripe, including recipient, tax, amount and 14-day terms. Finalise and deliver manually. Reopen the quote and confirm a matched deposit before the manual project checklist. The final balance requires recorded final acceptance. Do not start this flow for an already billed contract.
- At handover after both payments match, verify no subscription already exists. Confirm the Stripe customer ID and signed monthly amount, then approve the link. Review and privately share the Checkout link with the verified client. Payment starts at checkout. Confirm the subscription and matched first payment before recording handover. For an externally activated subscription, record handover and link its active subscription ID instead. Replay any missed initial invoice event after linking.
- A new checkout, charge or email is never triggered by a redirect. If approval is interrupted, inspect Stripe first. Retry the same operation within 23 hours. An expired link, changed approval, missing receipt, or unresolved mismatch requires manual review. Never clear the approval to generate a second payment request. Reconcile missed deliveries against Stripe and resend the original signed events. Refunds, disputes and failed renewals stay under review even after retries. Resolve changes and cancellations directly in Stripe. No automatic client access changes or audited clearance yet.
- Release checks still require provider confirmation of live settings, first genuine payment and renewal reconciliation. Test fixtures never count as real client evidence.

## Sandbox reconciliation · 17 December 2026

Open **Business overview → Review Stripe sandbox payments** after deploying the CRM changes. The report uses signed sandbox receipts only. It never counts test money as revenue, changes a live project or grants portal access.

1. An authenticated owner can approve one fictional £1,375 deposit invoice. This creates a test customer without an email, excludes pending items and disables automatic advancement. No real quote, payment method or customer is submitted. The customer is named **CRM reconciliation test**.
2. In the dedicated sandbox, pay that invoice with a Stripe test method. A manual paid marker is insufficient. Refresh the report after delivery. Confirm the matching deposit unlocks the balance action.
3. Separately confirm fictional acceptance and approve the £1,375 balance. Verify another invoice reference with the same agreement. Pay with a test method and confirm a total of £2,750. Replay delivery and confirm the total stays unchanged.
4. Refund the test balance and verify it moves to review. The remaining matched total should be £1,375. Any partial refund or dispute also excludes the whole affected payment pending review. This is a test matching total, not a cash ledger.

The exercise has a single database record and fixed stages. Refresh before retrying an interrupted request. Retries reuse operation keys for up to 23 hours after stage approval. After that, inspect the existing Stripe objects before any manual recovery. Do not delete approval records to retry. The report refuses to calculate a partial total above 5,000 evidence records.

The trusted adapter records hashed customer, agreement, signed version, stage, provider object and exact pence. A new invoice must carry the same opaque reference as the server binding. Subscription invoices must carry the matching subscription metadata snapshot. Delivery order does not matter. Unlinked historical receipts cannot be promoted to matched by amount. No existing test payments were migrated.

**Hosted result on 17 December 2026** — Verified on deployment `0fd588d`. Stripe rejected the initial email invoice before creation. The corrected test reused the fictional customer with automatic advancement off. The deposit (0009) matched £1,375 and unlocked the balance (0010). Both matched the same agreement for £2,750 combined. Refunding the balance left £1,375 matched and one £1,375 balance under Refund review. Stripe delivered a manual replay of the same refund event at 23:30 UTC. The report still showed one refund and one matched deposit. Historical receipts without amounts show Amount unavailable.

**Owner decision** — Hold failed renewals, refunds and disputes for review. Leave existing client access unchanged. A later successful retry alone cannot clear a renewal flag. The renewal retry was verified locally.

**Remaining sandbox check** — Verify a hosted renewal bound to a signed agreement. Keep the test receiver separate.

## Phase 15 · Sandbox verification

Signed local fixtures exercise all five event types, retries, partial amounts, wrong customer, stale and forged signatures, wrong mode and duplicate receipts. A £1,375 paid event must also match one paid, test-mode GBP [Invoice Payment](https://docs.stripe.com/api/invoice-payment/object) backed by a PaymentIntent on the retrieved invoice. Missing, incomplete or off-platform evidence cannot set the full-payment flag. This is a historical sandbox observation only. It never authorises portal access.

**17 December 2026 · Provider evidence** — Two fictional £1,375 payments were fully refunded in William Purnell CRM sandbox. First invoice declined then succeeded, duplicate delivery received 204 with one paid receipt, £1 partial then £1,374 remaining refunded. After deploying the receiver and extending the destination to eight events, the second invoice generated verified paid and charge.refunded receipts sharing a payment hash. The refund carried 137500 pence and required review. No automated entitlement changes. Charges and Refunds and Payment Disputes are read-only. Customers and Invoices retain write. A third fictional deposit was disputed and the dispute accepted in the sandbox. The original deliveries returned 204 without receipts because the receiver skipped du_ identifiers. After b2e4a10, both manual replays returned 204 and Atlas held one receipt each for creation and closure with 137500 pence, review required and paidInFull false. Both read back the current lost status after closure. A fresh test on fictional invoice 0007 recorded needs_response before closure and lost after acceptance, both flagged for review and unpaid on the reversal receipts. Invoice 0006 was voided and had no paid receipt. Invoice 0008 was labelled 50% final balance and paid £1,375 using a test card. Atlas recorded invoice.paid with paidInFull true. The receiver still cannot distinguish deposits and balances of identical value without an agreement binding. No payment grants access. Stripe separately confirmed two £350 test-clock payments followed by cancellation. After e8f4583, replays of the two £350 invoice.paid events produced two verified payments under one subscription hash, one initial and one renewal. Full subscription lifecycle and agreement reconciliation remain outstanding.

**Repeatable dashboard check** — Sign in and select William Purnell CRM sandbox. Verify the fictional recipient has no real email. Finalise the £1,375 draft without sending, exercise a decline followed by success using [Stripe test methods](https://docs.stripe.com/testing), and resend the paid event. Check that each distinct event has one hashed receipt, only verified payment counts and no client eligibility changes. Use separate fictional invoices for void, refund and dispute checks. Test balance and £350 renewals separately. The sandbox webhook records charge.refunded, charge.dispute.created and charge.dispute.closed for review. The receiver also checks £350 subscription_create and subscription_cycle invoices independently. It does not grant service access or handle cancellation. Do not expand API permissions or enable live keys for this check.

## Owner workflow · 17 December 2026

**Initial sandbox configuration · 17 December, superseded by provider evidence above** — William Purnell CRM sandbox has a dedicated two-permission key (Customers and Invoices write) and an active five-event destination. The private Vercel project holds both sensitive variables. A duplicate fictional £1,375 draft generated a signed invoice.created event. The deployed receiver retrieved the invoice and stored one matching hashed receipt with paidInFull false. An unsigned request returned 400. No invoice sent. Finalisation, failure, settlement, refunds, disputes and recurring billing still need provider tests. The sandbox cannot grant real access.

1. Open a new synced booking in [the CRM](https://www.william-purnell.com/crm). Verify the attendee, confirm attendance and review discovery. If no Fathom recording was approved, check the original call notes yourself.
2. Review workload and pricing in the brief. Record the implementation offer decision after confirming attendance. A separate audit needs its existing payment schedule.
3. Open **Prepare a quote**. Agree the legal customer, outcome, delivery dependencies, scope, client inputs, exclusions, acceptance tests and support response target. Check the editable prices. Review the discovery requirements and save.
4. Compare the exact setup, deposit, balance, monthly fee and total. The 14-day acceptance window currently starts at version creation. Save a fresh version before eventual issue if necessary. Approve internally. This cannot send an agreement or invoice. Any revision clears approval. Changes to booking, discovery, research or pipeline can require a fresh review.
5. Preserve the original terms for existing clients. The September example informed the outcome, requirements, exclusions, service and dependencies sections only. No customer data from that document was imported. Keep quote versions in scope for manual prospect removal.

New quotes use no VAT, £2,750 minimum build and £350 minimum monthly. Setup defaults to 20% of estimated annual value less 12 months of service, subject to the floor. Extra work starts at £50/hour or £350/day. Client data stays with the client and software IP with William Purnell Ltd. A 50% deposit follows signature, with any odd penny in the pre-handover balance. Invoices have 14-day terms. Monthly service starts at handover with authorisation.

### Collect signatures manually

1. Check the legal supplier, client and signatory details and agree the contract wording separately. Complete pipeline updates before final approval. A new decision, booking change or status change can invalidate an unsigned version.
2. Approve the exact version. Print or save as PDF with browser headers and footers disabled. Review every page for clipping, private notes and any CRM URL. Check the version fingerprint, dates, scope and price. The quote is a commercial schedule. Attach it to the agreed contract and arrange signatures yourself.
3. Verify authority, signing date and the exact version against the returned document. Keep the original in a restricted client subfolder of **CRM Client Files**. Never share the parent. Use a unique reference such as **Agreement 001**.
4. Before expiry, reopen the quote, enter the authorised signer, UK signing date and reference, confirm the check and select **Record signature and lock version**. If a signed copy differs, is late or the record is stale, stop and reconcile manually. Never backdate or reissue a signed version silently.
5. The CRM stores the owner’s attestation, timestamp and quote fingerprint. It cannot authenticate the external document. New manual versions require that record before marking won. Verify the deposit separately before starting delivery. Recording a signature sends nothing and grants no access.

### Stripe sandbox and release

The private webhook is `https://william-purnell-crm.vercel.app/api/stripe-sandbox`. Use only the William Purnell CRM sandbox, a dedicated restricted test key in `CRM_STRIPE_SANDBOX_KEY` and its own [webhook signing secret](https://docs.stripe.com/webhooks) in `CRM_STRIPE_SANDBOX_WEBHOOK`. Both are sensitive variables in the private CRM project only. No live key is accepted. Subscribe to invoice.created, invoice.finalized, invoice.payment_failed, invoice.paid and invoice.voided as account events.

The endpoint is disabled without both credentials. It checks signed test events and reads back a £1,375 GBP invoice. It stores an event hash, object hash, time, type and full-payment indicator under a separate preference key. No lead lookup, payment entitlement, email or invitation. Verify duplicate and partial payments and exercise refunds and disputes separately. Before live use implement an approved invoice queue, bind verified signature, customer, currency and exact amount, reconcile settlements and reversals, and require a separate live decision.

## Implementation checkpoint · fictional workspace

Editable terms, supersession, signature rehearsal, split invoices, refunds and the sandbox-only Stripe adapter passed scoped lint and three commercial tests including signed fixtures. No Stripe account was modified. The 14-day validity and invoice due date are example defaults. Legal wording, signer verification and real provider reconciliation remain release gates.

Turn confirmed requirements into a signed and paid agreement. Depends on 5D and reviewed discovery notes.

## Codex implementation sequence

- [ ] 9A Use the [Phase 6 internal pricing rules](06-research.md) in packages/crm/server/offers.js as a starting point for new implementation drafts. Technical Document Search and Workflow Automation start at £2,750 plus £350 monthly. Target 20% of estimated annual value for setup plus 12 months combined. Allow offer edits before issue, snapshot the approved version and preserve existing client terms. Keep data/architectureAuditOffers.js audit schedules separate.
- [ ] 9B Draft scope, exclusions, prerequisites, acceptance, support, rates, tax status, expiry and payment stages. Default implementation split 50% deposit and 50% before handover. Store integer pence.
- [x] 9C Record owner verification against the approved version and lock it. Signing happens outside the CRM.
- [ ] 9D After signature and payment-request approval, create or reuse a Stripe customer and hosted deposit invoice. Store provider IDs only. Verify signed events, customer, agreement, currency, amount and settlement before eligibility.
- [ ] 9E Reconcile invoices, payments, disputes, refunds and failures. Flag reversals for review. No automatic invitation.
- [ ] 9F Require fresh approval on edited quotes, emails or payment requests. Record decisions and idempotency keys.

## Will · manual actions

Confirm non-VAT status, minimums, client rates and terms before issue. Verify the manual signing and sandbox payment workflows.

## Acceptance and verification

At minimum price collect £1,375 twice and defer £350 monthly until handover. Test forged, duplicate, late and partial payment events. Repricing must leave signed clients unchanged. See [Stripe hosted invoices](https://docs.stripe.com/invoicing/hosted-invoice-page).

Apply the [security checks](security.md) and record results in the [tracker](README.md).
