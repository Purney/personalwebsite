# 14 · Business intelligence

Business overview separates matched receipts by signed agreement from forecast monthly and annual service fees. Contribution uses recorded costs only and is suppressed without receipts or costs or during relevant payment reviews. Seven cost-equivalent hours per day. Sales cohorts use a matched deposit for paid conversion. Remaining estimates, missing plans, pending invoices, scope changes and first recorded reply times support weekly review. Capacity stays unset. No client data goes to a model.

**Live owner report** — [Business overview](https://www.william-purnell.com/crm?report=overview) groups bookings by intake month and route, separates manual handover forecasts and project costs from provider cash, and flags overdue work. No model calls or customer messages. Cash reconciliation and capacity planning still need verified sources.

## Implementation checkpoint · fictional workspace

Scoped lint, five tests and full fictional Chrome journeys at 1280 and 360 pixels passed. Reports appear after creating a draft. They use cumulative synthetic data. Paid and failed invoice events, partial costs, cancellation and refund handling are tested. The assistant uses local guidance with a scoped server-only ranking adapter tested behind a fake provider. No live data or automatic messages.

Use reconciled records from 7–13. Keep all reports owner-only.

## Codex implementation sequence

- [ ] 14A Build apps/crm/app/reports with collected cash, outstanding balances, recurring revenue and churn. Separate one-off payments and forecasts.
- [ ] 14B Report booked-to-attended, qualified, proposed and paid conversion by route and cohort.
- [ ] 14C Subtract recorded labour, processing, hosting and fees per agreement. Flag missing costs.
- [ ] 14D Compare available time to committed delivery and support hours.
- [ ] 14E Add packages/crm/server/assistant.js for scoped, evidence-linked OpenAI answers and drafts. Enforce spend limits and provide manual fallback.
- [ ] 14F Suggest reviews, retention actions and relevant expansion offers for active clients. Never send or change records automatically.

## Will · manual actions

Review margins, forecast assumptions, AI access and expenditure.

## Acceptance and verification

Reconcile a refund, cancelled subscription and outstanding invoice. Check that private reports reject portal identities and an embedded instruction cannot trigger a send or expose another client.

Apply the [security checks](security.md) and record results in the [tracker](README.md).
