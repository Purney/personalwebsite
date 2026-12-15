# 8 · Meetings and pilot migration

Link meetings to 5D records after recording and retention review.

## Codex implementation sequence

- [ ] 8A Add packages/crm/server/fathom.js. Match by meeting reference, time and attendees. Queue uncertain matches.
- [ ] 8B Build scripts/crm-import.mjs with dry run, source IDs, duplicate detection and reversible batch IDs. Inventory one existing client and one prospect, roughly ten meetings. Start with metadata from the supplied local Clients folder. Keep raw files outside Git.
- [ ] 8C Extract evidenced pain, budget, stakeholders, commitments and deadlines from discovery, MVP, demo, setup and handover calls.
- [ ] 8D Suggest won, lost, follow-up or unclear. Require confirmation before pipeline changes.
- [ ] 8E Convert approved notes into requirements, missing inputs, quote drafts and tasks. Keep private remarks out of client content.

## Will · manual actions

Confirm recording rights, matches and existing contract terms. Approve the dry run before importing.

## Acceptance and verification

Import synthetic records twice then reverse the batch. Preserve unrelated edits. Ambiguous calls remain unlinked and imports trigger no invitations, emails or invoices.

Apply the [security checks](security.md) and record results in the [tracker](README.md).
