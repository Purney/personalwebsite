# 7 · Pipeline and correspondence

## Live scope · 16 December 2026

Will chose manual replies and CRM drafts. Gmail access, automatic thread matching and client-facing email dispatch remain off. The production dashboard uses the existing owner session. Open [Sales pipeline](https://www.william-purnell.com/crm#reviews) and select the contact. The dashboard lists the earliest next task, including opportunities outside the recent 50.

- Attendance becomes available after the 30-minute call. Confirm any no-show before preparing a rebooking message. Confirming a missed call or recording a proposal schedules reviews at 2, 7, 14 and 60 days. Enquiries start with an immediate review. Marking won protects the contact as a client. Marking lost enters the manual retention process.
- Complete, cancel or snooze the earliest reminder, or add a two-day or seven-day review. Return a dormant opportunity to review manually. Schedule actual calls through the booking system. A reschedule replaces the attendance task. A new booking holds prior active follow-ups for the same address.
- Verify ambiguous identities before using drafts. Approval records the exact draft and time without sending. Copy the approved wording yourself. Archive it and record replies after checking the mailbox. A reply withdraws pending correspondence. Confirmed opt-outs suppress follow-up work for the address, including future opportunities. Booking service messages are separate.
- The private worker checks every five minutes. When reviews are due, it claims one generic daily email for the owner after 08:00 Europe/London, including weekends. It sends no prospect details. Check the dashboard if a send is uncertain. Pausing owner alerts also pauses this reminder.
- Keep the sales history, draft approvals and manual reply metadata in the same manual retention review as the opportunity. Preserve suppression information separately when arranging erasure. No backup change.

The server uses `live-sales.js` and `tasks.js`. The owner form checks the opportunity, retention and workflow revisions inside an Atlas transaction. Separate provider consent and a data policy are still needed before importing correspondence. The synthetic workflow below is local only.

Use 5D–F activity history. Research is optional.

## Synthetic rehearsal · 15 December 2026

Will approved reviews at 2, 7, 14 and 60 days, a read-only hosted view behind owner MFA and editable local examples. The simulation clock starts at 22:00 UK time on 17 December 2026. It uses the Phase 6 fictional contacts with separate lifecycle state. Changing a research example does not change its pipeline scenario. Use fictional details only.

| Example | Starting point | Try locally |
| --- | --- | --- |
| Asha Bell | Call ended, attendance unknown | Confirm a no-show and check the draft. Approve it, simulate a reply and replay the same message. Verify one history entry and no active draft. |
| Sam Reed | Owner confirmed a missed call | Review the rebooking draft. Archive an approved draft and advance time to see a fresh decision. Rebook and check stale reminders are cancelled. |
| Ellis Shaw | Proposal under review | Snooze or cancel the earliest reminder, simulate a failure or progress to won. Check that older tasks cannot trigger correspondence. |
| Jo Grey | Reply awaiting identity review | Dismiss the ambiguous match before deciding what happened at the meeting. No message content is imported. |

### Where to try it

- Hosted [sales pipeline](https://www.william-purnell.com/crm?pipeline=demo-detail) requires owner MFA and the existing demo mode. Fixed examples only. Changing tabs does not read production opportunities. Only logout submits a form. Visit the matching call brief for pricing and research.
- Run `npm run dev:research` then open the [editable pipeline](http://127.0.0.1:4317/pipeline/demo-detail). Advancing time affects every fictional record. Reset restores the whole board. Closing the server discards edits. There is no login on this loopback-only developer server.

### Implemented and testable

- [x] [Task and stage rules](../../packages/crm/server/tasks.js) track an owner, outcomes, next action, review history and approvals. A 30-minute sample meeting requires explicit attendance confirmation. A no-show is independent of loss. A new booking resets attendance.
- [x] Review dates use elapsed days from the confirmed no-show or proposed stage. Day 60 prompts a decision. Dormancy is manual and starts a separate 60-day reactivation review. Extra reminders can be added for two or seven days. Snoozing moves the earliest review one day beyond its due time or now, whichever is later. Due reviews are consolidated when drafting.
- [x] Draft approval records the exact fictional text, time and owner. Approval, archive and discard never send. New drafts start unapproved. The inbox shows outstanding decisions, overdue tasks, replies, unmatched contacts and simulated failures. A stop event withdraws queued work. Internal activity does not advance the prospect retention clock.
- [x] [Fictional message events](../../apps/crm/preview/pipeline.js) require approved metadata, the business mailbox, a single verified matching contact and the expected thread. Message IDs are deduplicated within each lead. No Gmail connection, mailbox permissions, API requests, email delivery or CRM worker changes.
- [x] [Local store](../../apps/crm/preview/pipeline-store.js) requires isolated disposable MongoDB. A board revision protects concurrent updates. The [owner view](../../apps/crm/app/pipeline/view.js) escapes display values and renders interactive controls only locally.

Verify with the [pipeline tests](../../packages/crm/server/tasks.test.js), the full [test and browser commands](06-provider-setup.md) and `npm --prefix apps/crm run build`. Test the hosted path signed out and confirm authentication is required before any sample is returned.

## Codex · production work remaining

Keep these unchecked until real integration is separately enabled. Use immutable contact and opportunity IDs, durable per-record versioning, independent access checks and atomic approval invalidation. Enforce mailbox-wide message uniqueness and opt-outs across duplicate contacts. Recheck eligibility and the exact approved draft immediately before any future send. Include histories in the three-month unsuccessful-prospect retention policy, backup and restore rehearsal.

- [ ] 7A Add apps/crm/app/pipeline with booked, attended, qualified, proposed, won, lost and dormant states plus next action and owner.
- [ ] 7B Store scheduled, snoozed, completed and cancelled reminders in packages/crm/server/tasks.js. Record approval history.
- [ ] 7C Link approved Gmail threads for hello@william-purnell.com by message ID and verified contact. Review ambiguous recipients and minimise mailbox scopes.
- [ ] 7D Ask Will to confirm attendance after a missed slot. Draft a rebooking message only on confirmation.
- [ ] 7E Propose reviews at 2, 7 and 14 days, then dormant review at 60 days. Stop pending sends on reply, opt-out, rebooking or closure.
- [ ] 7F Alert via inbox and email on overdue tasks, replies and failures. Require separate approval for every send.

## Will · manual actions

Cadence approved. Verify the hosted read-only board. Gmail permissions and any real sync or delivery are deferred. Before production, confirm the mailbox scope and complete the [recovery and privacy checks](05-privacy.md). Confirm missed calls and review each draft individually.

## Acceptance and verification

Replay one thread, reschedule a call and reply before a reminder runs. Expect one timeline copy, cancellation of stale tasks and no unsolicited email.

Apply the [security checks](security.md) and record results in the [tracker](README.md).
