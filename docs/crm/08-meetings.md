# 8 · Meetings and pilot migration

## Individual discovery review · 16 December 2026

The live route below supersedes the rehearsal instructions for discovery calls only. No backfill, webhook, automatic sale decision, model call, quote, payment or prospect email. Backups remain deferred.

### Owner checklist for the first call

1. Use a new synced booking. Arrange recording permission with attendees and check Fathom sharing and retention settings independently. Use the booked email on the calendar invitation.
2. Open [the CRM](https://www.william-purnell.com/crm), open research and pricing, resolve identity warnings and confirm attendance after the call. Open **Find a matching Fathom recording** in Discovery notes.
3. Check the attendee, speaker, recording number and UK time against Fathom. Leave the page if anything is unclear. No transcript is requested by viewing this page.
4. Only with permission, tick the box and review that recording. This consumes one approval. The server selects up to three guest excerpts per topic using keywords. Check timestamps and context in the original. Missing excerpts do not mean a topic was never discussed.
5. Write at least one concise note, excluding sensitive details. Confirm and save within 15 minutes. Reopen the brief and check the notes. Closing without saving discards the draft. There is one saved discovery review per booking. Correct mistakes through a controlled records correction, never by importing a different call over it.
6. Record outcomes separately in the sales workflow. At the three-month unsuccessful prospect review, include discovery notes and identifying references in manual removal. Review the source recording separately. Client retention is separate.

### Implementation and verification

- `apps/crm/app/workspace.js` checks origin, owner and workspace. `live-brief.js` links to `recordings.js`. The route requires production and `CRM_FATHOM_API_KEY` in william-purnell-crm only. To disable retrieval, revoke the dedicated William Purnell CRM key in Fathom and remove the Vercel variable, then redeploy. Rotate by replacing that sensitive variable and redeploying.
- `packages/crm/server/recording-review.js` uses [meeting metadata](https://developers.fathom.ai/api-reference/meetings/list-meetings) created from one hour before to 24 hours after the booking, at most three pages. It checks the recorder, exact scheduled start, unique invitee and speaker again before the [single transcript request](https://developers.fathom.ai/api-reference/recordings/get-transcript). Missing or ambiguous matches stay blocked. No manual ID override.
- The owner, booking versions, action and recording are bound to expiring signed forms. A transaction consumes approval before retrieval. Failed reads require new approval. Reviewed notes are embedded in the opportunity. A unique match lock prevents duplicate saves and audit entries record the decisions without transcript content.
- Run `npm test -- packages/crm/server/phase5.test.js packages/crm/server/fathom.test.js` and `npm run build:crm`. The tests use a temporary replica set and synthetic responses. A real transcript remains untested until individually approved.

## Historical rehearsal notes

## Saved rehearsal · 16 December 2026

The optional hosted editor is restricted to an authenticated owner, CRM_RESEARCH_DEMO=true and CRM_REHEARSAL_EDIT=true. Provision a dedicated Atlas credential for crm_rehearsal only in CRM_REHEARSAL_URI. Never reuse booking or CRM credentials. The owner dashboard links to /crm?work=demo-call-1 when enabled. The existing read-only examples are unchanged. Keep all data fictional. No hosting or credential change is part of this commit.

Use `npm run dev:research -- --persistent` to reopen [the saved board](http://127.0.0.1:4318/pipeline/demo-call-1). The ten fictional records were imported on this computer. The optional standalone loopback MongoDB stores the pipeline and meeting board in Git-ignored `.crm-rehearsal/mongo`. The research briefs are refreshed on startup. Keep this local database synthetic only. It has no user authentication or production backup. **Reset all examples** clears the board even in saved mode. Use the disposable preview below for destructive rehearsals.

1. On Asha's call, use **Exclude** or **Restore** to check the evidence before approval. Approve notes to freeze the selection, unlock internal tasks and see a controlled draft scope. The example email requires the complete example and a separate decision after attendance. Open the opportunity, confirm attendance, then return via **Review fictional meetings**. Approval records the text without dispatch. Confirming a follow-up creates a review in two days.
2. Use the pipeline inbox for open tasks, unmatched calls and draft reviews. Approve Robin's demo notes, then open the later setup call to see earlier approved work for that account. No historical agreement is repriced.
3. For Ellis, review verbal acceptance independently. Only the owner can mark the proposed opportunity won. There is no signature, deposit, portal invitation or Stripe action.

### Integration boundaries

- **8F** Local persistence uses the existing revision check on the synthetic board. The hosted MFA deployment remains on Phase 7. Real per-company storage, production authorisation and recovery testing still need verification.
- **8G** The [Fathom meeting format](https://developers.fathom.ai/api-reference/meetings/list-meetings) is simulated in `apps/crm/preview/meetings.js`. The adapter accepts an independently bound recording ID, scheduled time and matching attendee and speaker. [Webhook verification](https://developers.fathom.ai/webhooks) uses the signed bytes and a five-minute window. A unique message ID guards the queue. Only IDs and pending status enter the queue. No public receiver or real retrieval is enabled. Before enabling, deduplicate by recording and revision across delivery IDs, and verify provider permissions and owner-approved mappings.
- **8H** Two real OpenAI calls used only fictional guest wording on 16 December. Shared monthly spending counters were used in Atlas. No production CRM records were imported. Saved labels for 12 lines are bound to source hashes. The browser never holds the key or calls the provider. The offline examples use those labels for review and controlled rules for scope. Other calls use local rules. No model output can issue a quote, change an opportunity or send mail.
- The explicit CLI `node scripts/meeting-check.mjs --fictional` is a paid check. It skips previously attempted hashes on this computer. Reconcile uncertain charges before any retry. Never remove the local markers for routine use. The adapter rejects over 120 guest excerpts or any excerpt over 500 characters, and checks results in groups of 12. Production needs long-call handling, durable cross-worker deduplication and recording and retention approval before sending any real content.
- **8I–8K** Owner review, outcome gating, task completion, earlier calls, an inbox and one Technical Document Search follow-up template work locally. Quote editing and issue belong to Phase 9. The current examples do not provide a general-purpose quote writer.
- **8L** Keep real recording ingestion, CRM sync, email and deployment deferred. Confirm the allowed recordings and storage policy, document processing permissions and deletion, and prove isolation and recovery before a real pilot.

### Verification · 16 December 2026

All 179 tests in 22 source files passed with `npm test -- --exclude ".vercel/**"`. Scoped ESLint and `npm run build:crm` passed. Headless Chrome completed the disposable flow at 1280px and 360px. The saved board retained all ten imports and the two saved results across two restarts. The application saved only classifications from the provider. The live test needed the Windows IPv4 DNS resolver for the Node process because its default Atlas SRV lookup returned ECONNREFUSED. No system network settings changed.

## Disposable rehearsal · 15 December 2026

Run `npm run dev:research` and open [Meeting review](http://127.0.0.1:4317/pipeline/demo-call-1). The local server uses the same disposable MongoDB board as Phase 7. Restarting or resetting the pipeline clears the rehearsal.

1. Check the dry run, then select **Import fictional calls**. Ten recordings represent two active opportunities, one unmatched call and seven historical meetings for a fictional existing client. Nine match uniquely. Jo Grey's missing reference keeps the call unlinked even with a clear verbal rejection.
2. Review Asha Bell's timestamped excerpts. **Approve notes** builds internal requirements, missing inputs, completable tasks and a Technical Document Search draft using Phase 6 pricing. Only the controlled scope and commercial defaults enter the draft. Check the budget separately. Open her opportunity to confirm attendance, return to the call, then confirm a two-day follow-up.
3. Try Ellis Shaw. Approving notes leaves the proposal open until **Confirm won**. No signature, payment, onboarding, email or portal access follows. Historical records never change pipeline stages or reprice an existing agreement.
4. Keep Jo's call unlinked. Reverse the latest batch. Reviewed records and pipeline changes remain. Import again to fill only gaps.

Use `node scripts/crm-import.mjs --dry-run` for a separate in-memory inventory and `node scripts/crm-import.mjs --rehearse` to check replay and reversal. Both commands accept only built-in fixtures. No access to the Clients folder, Fathom, mail, Stripe or model APIs.

The matcher in `packages/crm/server/fathom.js` requires an exact event reference, timestamp, guest and fictional contact. Fixed, attributed phrases provide the controlled handoff text. Contradictory decisions yield an unclear suggestion. Real transcript ingestion, verified identities, speaker attribution, free-text analysis and production rollback still need separate validation.

## Codex implementation sequence · live work still pending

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
