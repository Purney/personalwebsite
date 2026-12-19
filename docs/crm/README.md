# CRM delivery tracker

## Phase 15 · Pilot release verification

This release keeps the public portal restricted to the two test identities. See [release sign-off](15-release-signoff.md) for the remaining device, provider and real-client checks. After deployment run `node scripts/crm-release-check.mjs` while the pilot remains active. Check both Vercel deployments against the pushed commit. The script reads four public pages without credentials and checks private caching and sign-in boundaries.

- Phases 5–8 cover invalidated sessions, owner-only brief estimates, duplicate follow-up approvals and concurrent requests for a single authorised transcript.
- Phases 9–12 separate unresolved renewal failures from successful retries, exercise the real invitation functions with simulated receipts and retain the demo decision requirement when a client identity is withdrawn.
- Phases 13–14 add scheduled membership cleanup in client mode and reconcile open renewal amounts, approved estimates and support replies. The portal denies access at expiry even if cleanup runs late. File retention, export and Stripe cancellation remain separate operator actions.
- The offline fictional journey passed at 360 and 1280 pixels. Signed provider fixtures and local MongoDB tests do not certify an external Stripe sandbox transaction or a real client onboarding. No live client activation or backup changes are part of this release.

## 19 December 2026 · Local implementation through Phase 14

**Next step is [Phase 15 release and sign-off](15-release-signoff.md).** This entry supersedes older implementation checklists for the local branch. The last recorded hosted release is b8c2d14. The customer portal is still a test pilot. No backups, external sends, live payment actions or production changes in this batch.

- 64c4c81 and 9610662 add gated invitation redemption, reviewed client submissions, private PDF delivery and access withdrawal. d6388fa covers the route boundary. Account enrolment and recovery still require provider verification. One active client identity per project.
- 054ff31 adds the delivery board, separately approved scope estimates, reviewed demo excerpts and version-specific decisions.
- d652d89 adds printable handover records and failed renewal drafts for manual review.
- da06639 and 3126af9 add reviewed support conversations, service summaries and checks for operator-configured Vercel builds.
- bbe8b8f adds intake filters, conversion meters, churn and capacity planning. Recommendations stay local. Existing agreements and prices are unchanged.

Local checks passed for the private CRM production build, scoped ESLint and offline interface checks at 360px and 1280px. The CRM and portal suite passed 204 tests in 25 files. A subsequent focused run passed all 18 project tests including the added route test. These runs overlap. Hosted sign-in, real file transfer, real payments, client delivery and provider callbacks still require the controlled steps in Phase 15.

## 19 December 2026 · Workspace activation

**Live and verified at 15:55 UTC.** Vercel promoted b8c2d14. The scheduler wrote both workspace-gmail and workspace-drive checks to production at 15:55:23 UTC. Both signed-out pages returned HTTP 200 with private, no-store caching. Five integration tests and scoped ESLint passed. There were zero started projects awaiting folders and no messages in the label during the read-only check. Verify the first real draft and first private folder when eligible records arrive.

Google consent completed for the business account. The dedicated grant passed a fresh token check, live Gmail label scan and private Drive folder verification. Production-only credentials and the sync switch are installed for the next release. The empty label requires requesting a result count. No eligible project or labelled mail existed at activation. Confirm both workspace timestamps after rollout. A real labelled support draft and first paid folder remain Phase 15 checks. No automatic client email or sharing. Backups remain deferred.

## 19 December 2026 · Google Workspace rollout

The five approved commits through 729d7ac reached production. The private Vercel project now holds the business label, Drive folder and parent IDs. [Workspace activation](workspace-sync.md) supersedes earlier mailbox instructions. Activation still needs business Google consent. Backups remain deferred.

## 19 December 2026 · Delivery through reporting

- Phase 11 (8b56865) adds delivery plans, deadlines, estimate comparisons and version-bound reviewed demo IDs.
- Phase 12 (aabaff3) checks signed Stripe evidence again during production handover. Record training, monthly service, review and publication decisions separately.
- Phase 13 (396ef59) adds a support queue, response drafts, ticket replies, allowance reservations and overage approvals.
- Phase 14 (7dedb3b) separates cash from service forecasts and estimates contribution and workload. Figures depend on complete owner-entered costs.
- Phase 10 follow-up adds input assignments, copyable reminders and project checks in the existing daily owner digest. No real client invitation, support ingestion or client email is enabled.

### Phase 15 · Remaining work in order

1. Confirm owner MFA, second test passkey enrolment, removal of the temporary exception, account isolation, logout and verified recovery. Public portal remains a read-only pilot.
2. Review one authorised Fathom discovery call and the signed terms. Demo IDs currently record references only. No automatic imports. Keep manual sales replies, owner-entered research and manual signing.
3. Verify a real approved quote, deposit, final balance and client-authorised subscription. Test with signed-version evidence. Review reversals before access changes. Existing external agreements need a migration decision.
4. Before real portal launch, connect restricted Drive permissions, invitation redemption and published records, client approvals and ticket writes. Verify access expiry and withdrawal. Provide client-specific hosting targets and decide on mailbox access before automated monitoring and intake. Current checks use recorded health and manually entered tickets.
5. Check cost completeness, capacity when known, offboarding, cancellation and export with the owner. Backups deferred. No automatic payment or service changes from the report.

**19 December 2026 · Owner workspace and test portal** — The [CRM](https://www.william-purnell.com/crm) links to sales reviews, briefs, notifications, project reviews and payment evidence. A signed project shows the matched deposit separately from manual checks. Open a started project and choose **Portal preview** to draft short updates, review the client layout and remove entries. Only explicitly entered titles appear in this private preview. No publishing, file permissions, invitations or email delivery result from editing it.

The [portal](https://www.william-purnell.com/portal) now has a passkey pilot for approved test identities only. This supersedes older notes about a 404. Document titles are references to files held separately. Real invitations and account recovery remain pending. Backups remain deferred.

Verification included 188 CRM tests, scoped ESLint, the CRM build and offline Chrome at 360px and 1280px across eight example screens. Repeat the browser check with `node scripts/crm-interface-check.mjs`. For the final device checks, confirm owner MFA, North Quay Studio sign-in, refresh and sign-out, then complete Cedar Works enrolment in a timed window and confirm isolation in both directions after the exception is removed. See [owner actions](15-owner-actions.md) for the separate commercial checks.

**Phase 15 · 17 December 2026** — [Owner checklist](15-owner-actions.md) updated. Manual agreement verification locks new quote versions. The restricted Drive parent and empty Gmail label were created and checked. The chosen /portal path redirects from the bare domain to www and returns 404. Access remains closed. Weekly capacity is unset. Backups deferred.

**Release verification · 17 December 2026** — Both Vercel projects promoted `854664b`. All 218 tests in 30 files, scoped ESLint and both production builds passed. The signed-out report showed owner login with private no-store and noindex. Both Stripe variables were sensitive and restricted to private CRM production. A signed test invoice creation reached Atlas as unpaid. Unauthenticated webhook traffic returned 400. See [the commercial checkpoint](09-commercial.md). End-to-end client onboarding, signed agreements and live collection remain unverified.

**17 December 2026 · Owner workflow** — [Phase 15](15-owner-actions.md) consolidates manual steps. Private owner tracking is separate from external authorisation. Sandbox credentials were configured for the private CRM and the five invoice events. No automatic client invitations, contract sends, billing, Gmail imports, client file sharing or backup changes. Earlier rehearsal checkpoints below are historical.

**Phase 9 · 17 December 2026.** [Commercial workflow and provider setup](09-commercial.md) adds private implementation quote revisions and internal approval on real bookings. Signing is manual. Stripe receipts remain sandbox-only. No contract dispatch, live payment or automatic onboarding. Backups remain deferred.

**Phase 8 · 16 December 2026.** [Individual Fathom approval](08-meetings.md) starts in the brief after confirmed attendance. The dedicated key is a sensitive production variable in the private CRM only. No real recording approved or transcript tested. First live match and reviewed save remain manual. Backups deferred by owner.

**Phase 7 · 16 December 2026.** [Sales workflow](07-pipeline.md) adds owner-confirmed attendance, follow-up tasks, internal draft approvals, manual replies and a daily due-review notification. No Gmail access or prospect email dispatch. Phase 6 deployed in `5f6bde8` with 203 passing tests. Verified the signed-out boundary, active schedules and public disclosure. Live provider delivery is still awaiting a genuine event.

**Phase 6 · 16 December 2026.** [Live brief workflow](06-research.md) covers owner research, structured preparation, offer reviews, indicative pricing and generic reminders. The owner chose local recommendations, manual public-source review and no backups. Confirm the first genuine submission and reminder in production. Earlier synthetic checkpoints below are historical.

## Current production status · 16 December 2026

**Live intake enabled.** Will approved the temporary recovery gap and interim manual retention review, then explicitly deferred backups. Vercel promoted the production website with `CRM_SYNC_ENABLED` and `CRM_ENQUIRIES_ENABLED` set to true. Only new direct website bookings and new enquiries qualify. Both queues were empty, with no historical imports, failed alerts or new deliveries at verification. Verify the first genuine booking and enquiry against the dashboard and owner inbox. No backup schedule, export identity or recovery target is in place. Client-facing follow-ups still require approval.

## Previous cutover checks

See the [retention workflow](05-privacy.md) for current owner actions. The dashboard groups linked contacts, protects clients, flags uncertain matches and calculates review dates on access. Erasure remains manual.

Both Vercel projects promoted `855e4b6`. Verified the ten-call test survived reload, reversed the batch and confirmed zero imports. Removed all three rehearsal settings from the CRM project. The signed-in dashboard shows zero opportunities, zero alerts and an active email preference. The former editor returns 404. Vercel schedules the booking and private notification workers every five minutes. Both private endpoints reject unsigned traffic with 401. The enquiry expiry index is present. No historic bookings are eligible. The website sender is still paused pending the backup and retention decision. No real delivery has been observed. See [operations](05-operations.md) before making changes.

## Previous rehearsal checkpoints

16 December 2026 · Hosted editing deployed at `cd1f5a1` to both Vercel projects. All 198 tests and scoped lint passed. The private CRM build confirmed one rehearsal-only Atlas role over TLS and created, read and removed a temporary record. The marketing site returned 200. Signed-out dashboard, sample and editor returned the private login page. The CRM receiver and notification endpoints returned 404. Live sync and CRM email remain disabled. Next check is [owner MFA and persistence](production-checklist.md) in the hosted browser. Keep client data out of this board.

16 December 2026 · Release update superseding the local checkpoint below. All 197 tests in 29 files passed. The owner can review a read-only fictional engagement under `/crm?meeting=demo-call-1` with demo mode enabled. Hosted editing needs a dedicated Atlas identity. Created an owner-only Drive backup folder and a separate Stripe sandbox with a draft invoice. No live sync, delivery, payments or backup uploads enabled. See the [launch checklist](production-checklist.md) for outstanding implementation and owner decisions.

16 December 2026 · Start here after [website growth](../growth/README.md). See the [production checklist](production-checklist.md) for the rehearsal walkthrough, manual decisions and remaining engineering. Planning decisions are separate from verified deployments. Never put real records or secrets in this tracker.

| Release | Plan | Status | Next dependency |
| --- | --- | --- | --- |
| Sales | [5 · Foundations](05-foundations.md) | New bookings and enquiries enabled | Manual retention review, backups deferred |
| Sales | [6 · Lead intelligence](06-research.md) | Owner-entered research, qualification, pricing and pre-call reminders | Check the first live submission |
| Sales | [7 · Pipeline](07-pipeline.md) | Owner actions and manual correspondence | Confirm attendance, copy approved drafts and log replies |
| Commercial | [8 · Meeting intelligence](08-meetings.md) | Saved local rehearsal, two fictional OpenAI checks | Review examples and confirm the boundary for a hosted pilot |
| Commercial | [9 · Agreements and Stripe](09-commercial.md) | Owner quote workflow | Verify manual signatures and sandbox payments |
| Delivery | [10 · Onboarding](10-onboarding.md) | Internal checklist 2f8c034 | Settlement, passkeys and Drive |
| Delivery | [11 · Implementation](11-delivery.md) | Project log 24f3191 | Client approvals and monitoring |
| Delivery | [12 · Handover](12-handover.md) | External checks eb0e11e | Mandates and provider events |
| Service | [13 · Support and exit](13-support.md) | Manual tickets 72783cd | Inbound mail, monitoring and revocation |
| Service | [14 · Reporting](14-reporting.md) | Owner report 2aa18e8 | Reconciliation and capacity planning |
| Release | [15 · Will’s manual steps](15-owner-actions.md) | Open | Decisions, consent and acceptance |

Read the [security design and release checks](security.md) before each phase. Paths in the plans are proposed unless explicitly marked implemented. Each phase inherits those checks. Only Will approves commercial changes, client invitations, new correspondence and each follow-up. Existing scheduling messages continue independently. Defer the post-booking video, outbound prospecting and accounting sync.

## Manual work in order

- [ ] Before production data, choose identity provider, enrol passkey and recovery method, approve infrastructure costs, configure isolated projects, DNS, secrets and backup destinations. Run a recovery exercise.
- [ ] Before ingestion, confirm privacy wording, processing purposes, retention periods, recording notices, approved providers and who can access each source.
- [ ] Before pilot, verify the two company matches and existing contract, confirm migration results and approve integration scopes.
- [ ] Before billing, confirm templates, tax status, signature process, individual rates, response targets and cancellation examples. Complete a Stripe sandbox rehearsal.
- [ ] Before inviting clients, test as two unrelated clients and review actual Drive permissions. Approve each invite.
- [ ] Before handover, confirm acceptance, settlement, recurring authorisation and support terms.

## Evidence log

Latest checkpoint · 16 December 2026 · Phases 8–14 verified separately and committed locally. All 196 source tests in 29 files passed with two workers after parallel MongoDB startup timeouts. Both private Next.js builds and scoped lint passed. Headless Chrome at 1280px and 360px verified fictional agreement through support and exit, including £3,100 collected in the minimum-price example. The backup runner restored synthetic CRM records successfully. No real Stripe transactions, email, sync, deployment or live pilot. See [launch gates](production-checklist.md).

Phase 8 · 9497c22 · [Meeting intelligence](08-meetings.md) now has a [persistent local board](http://127.0.0.1:4318/pipeline/demo-call-1). Ten fictional meetings survived a restart. Two OpenAI checks used the shared spend ledger and fictional text only. Verified saved classifications are available offline. Real Fathom, live sync, CRM delivery and production rollout remain off.

Phase 8 · 15 December 2026 · [Phase 8](08-meetings.md) rehearses ten fictional recordings with nine unique matches and one held call. Review [local meetings](http://127.0.0.1:4317/pipeline/demo-call-1) using `npm run dev:research`. Import replay and reversal, separate outcome confirmation, internal drafting and task completion tested. All 173 source tests across 21 files, scoped ESLint, the CRM production build and Chrome at 1280px and 360px passed. Extraction uses known fictional phrases only. No production deployment, real imports, model calls, sync or CRM email.

Phase 7 · 15 December 2026 · [Phase 7](07-pipeline.md) uses four fictional opportunities. Will approved review reminders at 2, 7 and 14 days with a dormant review at 60 days. The [owner view](https://www.william-purnell.com/crm?pipeline=demo-detail) is read-only. Use `npm run dev:research` for disposable local edits. All 166 tests passed across 20 files, along with scoped lint, the CRM production build and Chrome checks at 1280px and 360px. Verify the hosted view after MFA. Live sync, Gmail and CRM delivery stay off.

Phase 6 · 15 December 2026 · Will confirmed access after the rewrite fix. [Private pricing](06-research.md) targets 20% of annual value for setup and 12 months combined, with £2,750 setup and £350 monthly minimums for both implementation offers. The guide flags funding gaps and keeps audit scopes separate. 152 tests passed in 19 files, the CRM production build passed and Chrome checked editable and read-only examples at 1280px and 360px. No customer import, delivery, external research, new model calls or quote issuance. Recovery, privacy, signed-out session checks and lifecycle integration remain outstanding.

- 15 December 2026 · Will approved Git deployment of the read-only synthetic workspace. Both Vercel projects now track main. [Deployment guide](06-vercel.md) includes release checks. Keep live sync and CRM email off.

- 15 December 2026 · Will approved limited owner summaries and three months for unsuccessful prospect research after last activity. [Phase 6](06-research.md) includes structured qualification plus owner corrections, private notes, route-specific capacity, draft reminders, [AI safeguards](security.md) and a transactional erasure rehearsal. [Privacy draft](05-privacy.md) updated.

- 15 December 2026 · Updated OpenAI key verified. [Provider checks and budget](06-provider-setup.md) cover three saved service recommendations and two retained reservations. The ambiguous example skipped generation. The offline preview supports reminder rehearsal. 130 tests passed in 16 files and Chrome passed at 1280px and 360px.

- 15 December 2026 · Will approved company websites, public professional profiles and a USD 20 monthly CRM OpenAI ceiling. Provider adapters and the due reminder worker passed synthetic checks. 128 tests passed across 16 files, scoped ESLint passed, Chrome walkthrough passed at 1280px and 360px.

- 15 December 2026 · [Phase 6 rehearsal](06-research.md) runs with `npm run dev:research`. Four fictional leads, constrained simulated recommendations, owner decisions, potential capacity estimates and versioned reminder drafts. Initial 120 Vitest tests passed in 15 files.

- 15 December 2026 · Will confirmed the live owner dashboard. Atlas confirmed a session for the pinned identity. The owner-only release is live at [the CRM](https://www.william-purnell.com/crm). Keep sync off until independent backup storage is chosen. Client portal and recurring email remain closed. See [record handling and draft notice](05-privacy.md).

- 15 December 2026 · Temporary signed receiver rejected an invalid signature (401) and altered test fixture (400), then accepted two fixed synthetic deliveries (204) with transaction rollback. Live checks found zero contacts, companies, opportunities, matching keys, activities and inbox items. Removed the test variable, restored owner-only deployment and verified receiver 404 and signed-out private no-store 200. One approved Mailgun test reached the business Gmail inbox. No routine email worker deployed.
- 15 December 2026 · 110 tests passed across 14 files and the CRM production build passed. Local encrypted snapshot drill restored all eight records collections with outbound mail paused. Production recovery and the 24-hour targets remain unverified.
- 15 December 2026 · Pinned the MFA-confirmed fingerprint. Production checks returned 303 to Google with the correct callback and host-only login cookie and 403 on cross-origin start. Live logout and revocation are outstanding.
- 15 December 2026 · Both Atlas runtime users were denied reads of booking and each other's data. Identity, activity and audit updates were denied. Transaction checks rolled back cleanly across four auth and eight records collections. Verified active owner and empty opportunities. Revoked the temporary setup account, cleared its local credentials and left both booking accounts unchanged. See [operations](05-operations.md).

- 15 December 2026 · Local 5B–5F work passed 107 tests in 14 files, scoped ESLint and both private production builds. Synthetic tests covered signed delivery, lost acknowledgement, ordering, ambiguous matches, owner actions, mail uncertainty and a partial record copy. See [release and recovery](05-operations.md) for remaining gates.
- 15 December 2026 · Will supplied a screenshot of the earlier successful five-minute check. Will chose work email, passkeys and verified recovery for clients. See the [client access runbook](05b-client-access.md). No client provider or live membership store is connected and no invites have been sent.

- 15 December 2026 · 5B local client access checks passed. Vitest ran 102 tests in 13 files including 46 CRM tests, excluding the duplicate .vercel staging copy. Scoped ESLint passed. Tests used signed synthetic provider responses and disposable MongoDB. Real passkey enrolment, verified reactivation, invitation delivery and provider integration remain pending.

- 15 December 2026 · CRM deployment dpl_GimzzUZjApATQEhxKhudpNPs5Wvk added fixed failure messages. The first attempt lacked MFA and was correctly denied. The successful retry is recorded above.

- 15 December 2026 · Design baseline recorded. No production provisioning, migration, messaging or billing authorised by a change of tracker status.
- 15 December 2026 · 5B local portal overview and indexes implemented. Nine tests passed against disposable MongoDB with simulated identities. No live access, login, download or write path. The 60-day window is measured as 60 consecutive 24-hour periods after service ends.
- 15 December 2026 · 5B OpenID Connect server logic, deployment configuration, owner policy, session revocation and portal binding implemented. Full Vitest suite passed 85 tests including 29 CRM tests. Scoped CRM ESLint passed. Synthetic signed tokens and local MongoDB only. No HTTP routes, production provider, real passkey, hosted roles or browser test yet.
- 15 December 2026 · [Google sign-in check](https://www.william-purnell.com/crm) deployed via separate Vercel project and four www rewrites. Site deployment dpl_9sQpoephjC1Dpc9n6xuKuoFisdQr, prior site dpl_7UV2qYMw4FDdWTr7FCZNrsQCzCSq, CRM dpl_HXqTap3y4xZmrf8wjPmjkCoTfMtc. Live homepage, general booking and CRM returned 200. Sign-in redirected to Google with the exact callback and logout returned to /crm. 34 CRM tests and scoped ESLint passed. Actual signed MFA evidence is pending. No live database, customer access or portal deployment. CLI changes are still uncommitted.
