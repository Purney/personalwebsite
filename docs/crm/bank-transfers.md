# Bank transfer billing

## One-time setup

Sign in as owner. In Payments, open Set up BACS invoices and enter the account name, six-digit sort code and eight-digit account number from your verified business bank account. Double-check them before saving. These details are stored in the private CRM records database and printed on issued BACS invoices. The form only creates the destination once. A change of bank requires a separately reviewed migration. Never paste credentials, card numbers or online banking codes.

## New implementation projects

1. On the client record, choose Manage payments and record BACS. Saving BACS as preferred preselects it for new drafts. A first quote without a preference requires a choice. Check the method in every draft. The whole agreement uses one method.
2. Agree the wording and fees, approve the quote and record both signatures. Mark the sale won. Existing agreements keep their original terms. The CRM blocks Stripe billing for BACS agreements.
3. In Payments, open the deposit under Ready to invoice. Check the billing address, supply date, amount and receiving account. Issuing assigns a unique WPB number. Save as PDF and review the output before sharing privately. No email is sent. Use that number as the transfer reference.
4. Confirm the cleared receipt as described below. The full deposit unlocks onboarding. Keep existing controls for portal invitations and documents.
5. Record final acceptance to prepare the balance invoice. Confirm the full balance before handover. Recheck receipts if a payment is reversed.
6. Record handover. The first service invoice is ready that day. Monthly drafts appear automatically on the corresponding UK calendar date, clamped to the last day of shorter months. The original date returns in longer months. Review the oldest unissued month first. No new period starts on or after recorded service end. Review any exceptional credits manually.
7. Invoices are due 14 days from issue. The existing owner review email includes billing when enabled. Overdue reminders are drafts to review and copy. No automatic collections, client emails or account suspensions occur.

## Reconciliation

- For an individual transfer, choose Record bank transfer. Enter only the cleared amount and actual date. Split payments covering several invoices manually. Never count the same money in Stripe and BACS.
- For a batch, open Match statement rows. Paste up to 200 relevant GBP credits as comma-separated text. Include the header below. Use a stable unique bank transaction ID. Exclude unrelated transactions and personal or account details.

```csv
date,reference,amount,transaction
2026-12-15,WPB-0000001,1375.00,TX-101
```

- Review the suggestions and tick each verified payment. Matching requires the exact invoice reference and amount, no earlier receipts and an unused transaction ID. Repeated references, partial payments, ambiguous entries and unknown invoices require manual review. A failed batch saves nothing. Raw statement rows are not stored. Confirmed transactions store a digest of the ID.
- To correct an entry, open Correct this receipt, give a reason and confirm. This preserves history and reopens the balance. It does not move money or automatically revoke existing access. Re-enter the correct receipt manually. Handle refunds or credit notes separately.
- For previously issued invoices, use Record an invoice. These standalone records contribute to BACS totals only. They cannot prove payment for a signed project. Project profitability uses linked Stripe and BACS receipts, including partial transfers. No historical record is automatically linked by client name or amount.

## Release verification

Use fictional data to verify protected invoice views, payment stages, duplicate approvals, partial receipts, correction history, monthly anniversaries, end dates, bank statement review and printing. Confirm the production owner pages require sign-in. Do not issue a real invoice for testing.
