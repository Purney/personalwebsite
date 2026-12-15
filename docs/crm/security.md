# 5A · Security architecture and release checks

## Boundaries

Use this repository. Keep the existing root Next.js website and booking database independent. Will selected www.william-purnell.com/crm, routed to a separate Vercel deployment. Website scripts and the CRM share an origin. A host-only cookie cannot isolate that path from other pages on www. Audit all scripts, origin policy and session protections before enabling data access. Keep the future client portal on a separate host. Restrict production deploy rights and review changes to shared code. No production secrets or data in previews. Keep each hosted client implementation in its own deployment and credentials under Will's accounts.

Will approved separate databases and restricted users on the booking cluster on 15 December 2026. This shares its all-IP rule, capacity and project administration. Require TLS, distinct least-privilege credentials, isolated backups and [database permission tests](05-operations.md). Leave booking permissions unchanged. Portal reads only dedicated published collections through packages/crm/server. Keep CRM notes, financial research, raw transcripts and billing secrets inaccessible to portal credentials. Keep documents in restricted Workspace folders. No CRM data in analytics, URLs, error bodies, source control or public caches.

## Identity and records

Use a maintained identity provider with enforced admin passkey/MFA, tested recovery and revocation. Bind Will to an explicitly provisioned issuer and subject. Deny public signup and role assignment. Validate issuer, audience, expiry, session and application on the server. Use secure HttpOnly host-only cookies, CSRF protection, short idle limits, reauthentication for privileged changes and immediate revocation. No use of booking management links for portal access.

Company → contacts and opportunities → meetings and activities → versioned proposals → signed agreement → payments, projects, milestones, tickets and usage entries. Carry company and agreement IDs through jobs, files and exports. Keep identities separate from contacts. Membership links a verified identity to one agreement and company. Grant only after verified deposit and Will's invitation. Record service end as an exact instant after calendar-month notice. After that allow only published document listings and authorised downloads for 60 days, then revoke all access including direct Drive grants. Handle renewals as separate agreements.

## Threats and required evidence

Phase 6 treats guest text, owner notes, public evidence and model responses as untrusted. Only allowlisted categories reach the model. No external tools, raw documents or free-text prompts. Reject extra inputs, duplicate categories, oversized model responses, tool calls, unrecognised fields and unsupported recommendations. Use locally defined questions and reminder copy. Limit ambiguous charges and fall back to local rules. Test with [synthetic inputs](../../packages/crm/server/research-integrations.test.js) and repeat these checks before adding any new model, document extraction, Fathom or email integration. This boundary does not protect future raw-text workflows automatically.

| Risk | Implementation and release test |
| --- | --- |
| Tenant data disclosure | Recheck membership and resource ownership per operation. Use explicit field lists. Test two companies, two agreements, revoked users, altered IDs, private fields and cache separation. |
| Stolen session or invitation | Single-use expiring invitations bound to verified recipient. Test replay, wrong audience, logout, recovery, revoked device and cross-origin writes. |
| Forged or repeated events | Verify signatures and freshness, persist unique provider event IDs, apply idempotent transitions, retry safely and reconcile out-of-order deliveries. Test duplicates and failure between write and acknowledgement. |
| Untrusted email, files or AI | Treat text as data. Restrict file size and type, quarantine pending checks, exclude credentials, constrain AI output and prohibit tool execution. Test misleading instructions and cross-client retrieval. |
| Accidental send or charge | Bind approval to exact version, recipient and amount. Editing invalidates approval. Separate automated authorised renewals. Test stale approvals and concurrent execution. |
| Data loss or compromise | Log actor, action, time, scope, opaque record ID and outcome in restricted append-only storage. Exclude payloads and credentials. Alert on unusual access and backup failures. Rehearse disabling integrations, revoking sessions, rotating keys and reviewing incident reporting obligations. |

## Recovery and privacy

Target at most 24 hours lost and 24 hours to restore. Schedule encrypted backups more frequently than daily with independent access controls. Include Drive recovery and protected configuration. Restore into isolation, check record counts, memberships and document permissions, reconcile Stripe before enabling workers and demonstrate both targets with timestamps. Test deletion after restore. Repeat after major storage changes.

Before collecting live data document purpose, lawful basis, processors, retention and deletion per record class. Separate portal access expiry from legal retention. Provide export and correction workflows. Booking preparation currently emails answers and stores submission state. Update notices before retaining answers in the CRM. Never rely on the booking store as a historical archive.

## Verification

Run scoped ESLint and Vitest with synthetic fixtures per slice. Add integration and browser tests when routes exist. Before launch build each deployment, inspect client bundles, test direct endpoints, restore backups and run a sandbox lifecycle through cancellation. Record evidence and gaps in the tracker. Disable affected workers, revoke credentials if necessary and preserve reconciliation records on rollback.

References include [Vercel project roots](https://vercel.com/docs/monorepos), [OWASP tenant isolation](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html) and [ICO data protection by design](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/accountability-and-governance/guide-to-accountability-and-governance/data-protection-by-design-and-by-default/).
