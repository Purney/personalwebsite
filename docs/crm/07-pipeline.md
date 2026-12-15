# 7 · Pipeline and correspondence

Use 5D–F activity history. Research is optional.

## Codex implementation sequence

- [ ] 7A Add apps/crm/app/pipeline with booked, attended, qualified, proposed, won, lost and dormant states plus next action and owner.
- [ ] 7B Store scheduled, snoozed, completed and cancelled reminders in packages/crm/server/tasks.js. Record approval history.
- [ ] 7C Link approved Gmail threads for hello@william-purnell.com by message ID and verified contact. Review ambiguous recipients and minimise mailbox scopes.
- [ ] 7D Ask Will to confirm attendance after a missed slot. Draft a rebooking message only on confirmation.
- [ ] 7E Propose reviews at 2, 7 and 14 days, then dormant review at 60 days. Stop pending sends on reply, opt-out, rebooking or closure.
- [ ] 7F Alert via inbox and email on overdue tasks, replies and failures. Require separate approval for every send.

## Will · manual actions

Approve cadence and Gmail permissions. Confirm missed calls and review each draft.

## Acceptance and verification

Replay one thread, reschedule a call and reply before a reminder runs. Expect one timeline copy, cancellation of stale tasks and no unsolicited email.

Apply the [security checks](security.md) and record results in the [tracker](README.md).
