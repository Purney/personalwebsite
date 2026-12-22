# Phase 15E · Owner directory and manual intake

Open [Client projects](https://www.william-purnell.com/crm?clients=all) after owner sign-in. The workspace shows recent activity. The directory searches the full list by name, work email, company and project and can narrow results to one stage. Search text is posted privately. Business overview retains the profitability and payments reports.

## Owner actions

- **Add prospect** creates an enquiry for private research and follow-up. Search first. Matching name, email and company reuse the contact. Conflicting matches need review before proceeding. Open a contact to record a call without retyping details.
- **Schedule call** reads UK slots from the website calendar. Check the recipient, time and topic and tick approval before submitting. This is the only intake action that creates a calendar event and starts booking communications. If the result is unclear, check Calendar and the workspace before retrying.
- **Log previous call** records the UK start time, attendance and private notes without sending a booking. Repeated or skipped local times on clock-change days are rejected. Open the call brief to review fit and the offer.
- **Add existing client** records the relationship. It does not import historical contracts, invoices, payments or access. Open **New project for this client**, enter a distinct name and choose the template. Review scope and fees before saving a private draft. Repeat for a concurrent project. Each agreement requires its own signature and matched deposit. Grant access separately.
- Use the contact page for call history, project actions, signed quote billing and matched payment history. Keep private notes out of guest-facing meeting topics.

## Verification

Use disposable MongoDB and simulated calendar requests for the Phase 5 intake tests. The owner uses the same booking worker and availability checks as the website. A time-limited signature on the exact request authenticates owner bookings between production services. Public submissions still require human verification. The existing CRM synchronisation sends confirmed bookings back to the workspace.

Check signed-out behaviour with `node scripts/crm-release-check.mjs`. For the first genuine scheduled call check a single calendar event, correct recipient, booking confirmation and synced brief. Do not create a live booking just to test the form without recipient approval.
