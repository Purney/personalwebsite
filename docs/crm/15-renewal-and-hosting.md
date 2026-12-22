# Phase 15 · Renewal and hosting checks

## 22 December 2026

- William confirmed the iPhone portal checks, including submitted information, milestones, logout and browser history.
- Stripe’s dedicated test account collected £350 at subscription creation and £350 at the simulated January renewal. Both invoices had zero outstanding. The subscription was cancelled after the second payment.
- The hosted CRM received created, finalised and paid receipts for both invoices. Both paid receipts matched the same signed fictional quote and customer, subscription and agreement. The pair contributed £700 to the [test report](https://www.william-purnell.com/crm?report=stripe-sandbox) only. The owner report can also contain older test payments.
- The verification used the existing test receiver and a separate operator check. No new subscription permissions, real billing, live invitations or changes to client access were needed.
- An isolated local project used the normal hosting check against a deliberately missing health page on the website’s Vercel hostname. The 404 triggered a labelled test message through Mailgun. Gmail confirmed one copy in the business inbox. A second check produced no duplicate. A simulated healthy response cleared the next day's review.
- The private deployment has no configured implementation targets. Scheduled checks run every five minutes. A failing observation can trigger the daily owner digest from 08:00 UK time when email is enabled. A failure after that day's digest can wait until the next day. There is no immediate outage alert or separate recovery email.

## Before the first client

1. William signs in to the [owner CRM](https://www.william-purnell.com/crm) and identifies an authorised opportunity. Check the booking, preparation answers, next action, recipient and quote. Only approve recordings you have permission to use.
2. Confirm the supplier details, final contract, client-specific price and service terms. Check Stripe verification and payouts privately. Record the signed version and confirm matching deposit evidence before approving access. Confirm the client contact, recovery contact and restricted document folder.
3. Supply the project reference and approved Vercel hostname when the implementation exists. The operator checks the expected build, configures the private health target and verifies scheduled monitoring. Use a controlled test deployment for failure and recovery. Never interrupt a client service.
4. Approve a single client pilot before enabling real invitations. Check the first reply and published information in the correct workspace. At handover, verify the balance and subscription authorisation separately.

## Repeatable operator checks

Run the Phase 5 integration tests and the deployment health and Stripe billing tests. For a new provider test, prepare the signed fictional plan with `renewalPlan` before subscription creation. Use the plan reference as subscription metadata `crm_reference`. Retain the timestamp privately. Check the test account, customer, two invoice IDs and subscription independently. Cancel the test subscription. Run `verifyRenewal` with these values and the original reference against the test receipts. Check the resulting report. The fixed exercise has a single immutable monthly binding. A different subscription requires a new exercise identifier or an isolated database. Never replace old evidence.
