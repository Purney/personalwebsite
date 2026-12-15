# CRM delivery tracker

15 December 2026 · Start here after [website growth](../growth/README.md). Planning decisions are separate from verified deployments. Update the status, evidence and next action after each slice. Never put real records or secrets in this tracker.

| Release | Plan | Status | Next dependency |
| --- | --- | --- | --- |
| Sales | [5 · Foundations](05-foundations.md) | 5B owner sign-in check hosted | [Verify Google MFA, pin owner subject and configure database roles](05b-auth.md) |
| Sales | [6 · Lead intelligence](06-research.md) | Planned | Verified booking feed |
| Sales | [7 · Pipeline](07-pipeline.md) | Planned | Contacts and task history |
| Commercial | [8 · Meeting intelligence](08-meetings.md) | Planned | Record matching and retention |
| Commercial | [9 · Agreements and Stripe](09-commercial.md) | Planned | Confirmed discovery outcomes |
| Delivery | [10 · Onboarding](10-onboarding.md) | Planned | Verified payment |
| Delivery | [11 · Implementation](11-delivery.md) | Planned | Readiness checklist |
| Delivery | [12 · Handover](12-handover.md) | Planned | Final acceptance |
| Service | [13 · Support and exit](13-support.md) | Planned | Active agreements |
| Service | [14 · Reporting](14-reporting.md) | Planned | Reconciled event and cost history |

Read the [security design and release checks](security.md) before each phase. Paths in the plans are proposed unless explicitly marked implemented. Each phase inherits those checks. Only Will approves commercial changes, client invitations, new correspondence and each follow-up. Existing scheduling messages continue independently. Defer the post-booking video, outbound prospecting and accounting sync.

## Manual work in order

- [ ] Before production data, choose identity provider, enrol passkey and recovery method, approve infrastructure costs, configure isolated projects, DNS, secrets and backup destinations. Run a recovery exercise.
- [ ] Before ingestion, confirm privacy wording, processing purposes, retention periods, recording notices, approved providers and who can access each source.
- [ ] Before pilot, verify the two company matches and existing contract, confirm migration results and approve integration scopes.
- [ ] Before billing, confirm templates, tax status, signature process, individual rates, response targets and cancellation examples. Complete a Stripe sandbox rehearsal.
- [ ] Before inviting clients, test as two unrelated clients and review actual Drive permissions. Approve each invite.
- [ ] Before handover, confirm acceptance, settlement, recurring authorisation and support terms.

## Evidence log

Latest checkpoint · 15 December 2026 · CRM deployment dpl_GimzzUZjApATQEhxKhudpNPs5Wvk adds fixed failure messages with the reason held in a five-minute encrypted cookie. All 34 CRM tests and scoped ESLint passed. Live Workspace callback verified the owner email, domain, token and presence of authentication method and time. Google did not include mfa in the methods. Access was denied. Retry in a fresh browser session with a password and a separate Google second factor. Do not relax the MFA requirement.

- 15 December 2026 · Design baseline recorded. No production provisioning, migration, messaging or billing authorised by a change of tracker status.
- 15 December 2026 · 5B local portal overview and indexes implemented. Nine tests passed against disposable MongoDB with simulated identities. No live access, login, download or write path. The 60-day window is measured as 60 consecutive 24-hour periods after service ends.
- 15 December 2026 · 5B OpenID Connect server logic, deployment configuration, owner policy, session revocation and portal binding implemented. Full Vitest suite passed 85 tests including 29 CRM tests. Scoped CRM ESLint passed. Synthetic signed tokens and local MongoDB only. No HTTP routes, production provider, real passkey, hosted roles or browser test yet.
- 15 December 2026 · [Google sign-in check](https://www.william-purnell.com/crm) deployed via separate Vercel project and four www rewrites. Site deployment dpl_9sQpoephjC1Dpc9n6xuKuoFisdQr, prior site dpl_7UV2qYMw4FDdWTr7FCZNrsQCzCSq, CRM dpl_HXqTap3y4xZmrf8wjPmjkCoTfMtc. Live homepage, general booking and CRM returned 200. Sign-in redirected to Google with the exact callback and logout returned to /crm. 34 CRM tests and scoped ESLint passed. Actual signed MFA evidence is pending. No live database, customer access or portal deployment. CLI changes are still uncommitted.
