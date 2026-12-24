# Recording bank transfers

## Owner workflow

1. Open Client projects and select the client. Under Payment history choose Manage payments and record BACS. Save the preferred method for reference. Check the signed agreement before deciding how to collect each invoice.
2. Issue the invoice through the agreed billing system. Ask the client to use the invoice number as the payment reference. For existing recurring collections, check the billing system first to avoid collecting twice.
3. Open Payments and choose Record an invoice. Enter the original invoice number, project and service, issue and due dates and total in GBP. Saving the record sends nothing.
4. After checking the bank statement, select Record bank transfer on that invoice. Enter the actual date and amount received. If one payment covers multiple invoices, allocate only each invoice’s share. Record partial payments separately.
5. Check the outstanding balance. If Stripe issued the invoice, reconcile the external payment in Stripe separately. Never enter a receipt already counted as a matched Stripe payment. If a payment is unclear or overpaid, investigate before entering it.

## Current boundaries

The preferred method is an owner note. The bank ledger is separate from Stripe reconciliation, project profitability, conversion metrics and automatic deposit or handover checks. Changing a preference does not amend quote terms, stop subscriptions, send reminders or grant access. Existing implementation quotes still require Stripe for the monthly service.

## Next improvements for recurring BACS clients

- Agree a payment method for each project and billing stage in the quote. Lock that choice when signed. Use explicit amendments for existing agreements.
- Link each receipt to an invoice and agreement. Require a reviewed allocation before using a bank receipt as evidence for a project milestone. Reconcile Stripe invoices paid externally using one canonical invoice identifier.
- Add a correction and reversal history, overdue review queue and recurring invoice drafts before automating reminders. Keep messages subject to owner approval.
- If volume warrants it, import statement rows for suggested matches. Require confirmation for splits, duplicates, unknown references and amounts that differ from the balance.
