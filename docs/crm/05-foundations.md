# 5 · Secure foundations

Keep booking independent while preparing private CRM and portal access. Start from [5A](security.md).

## Codex implementation sequence

- [x] 5A Document data flows, threats and recovery targets in security.md.
- [x] 5B Implement local membership checks, published overview and database indexes.
- [x] 5B Implement OpenID Connect callbacks, owner checks, revocable sessions and a session-bound portal reader locally.
- [x] 5B Configure Google Workspace and host the isolated MFA check on www under /crm.
- [x] 5B Confirm successful live owner MFA check from Will's screenshot.
- [x] 5B Implement and test local [client invitation and membership controls](05b-client-access.md).
- [x] 5B Pin the owner subject, integrate database sessions and verify isolated database roles. Follow the [authentication runbook](05b-auth.md).
- [ ] 5B Verify provider passkey evidence, recovery and restricted provisioning in a separate client sandbox before opening the portal.
- [ ] 5C Create apps/crm and apps/portal with separate sign-ins, private no-store responses, inbox and William Purnell branding. Keep the portal closed until phase 10.
- [ ] 5D Add companies, contacts, opportunities and immutable activity history in packages/crm/server/records.js. Flag ambiguous matches for review.
- [ ] 5E Extend lib/scheduling/store.js and preparation.js with a durable event outbox after notice changes. Sync confirmations, changes, cancellations and permitted answers to a signed receiver. Keep booking available during outages.
- [ ] 5F Add notification preferences, redacted audit events, retry monitoring and recovery drills before pilot.

## Local implementation · 15 December 2026

The [operations runbook](05-operations.md) tracks remaining release gates. Checkboxes above include production verification.

- [x] 5B–5C Wire the database session adapter, owner dashboard, activity history and inbox locally. The separate portal remains closed.
- [x] 5D Store opportunities, contacts, companies and append-only activity through transactions. Flag uncertain matches without merging.
- [x] 5E Queue signed booking changes, preparation completion and enquiries behind disabled flags. Defer retaining answers until privacy review.
- [x] 5F Add preference controls, an authenticated notification worker, retry logging and a partial synthetic recovery exercise.
- [ ] Verify production access boundaries, monitoring, delivery and a full isolated restore before pilot.

## Will · manual actions

Enrol passkey and backup access, approve hosting and identity choices, review notices and verify recovery.

## 5B integration contract

Run [createPortalIndexes](../../packages/crm/server/portal-indexes.js) with migration credentials before granting reads. Use a unique identityId and agreementId pair per membership. All IDs are opaque 32-character lowercase hexadecimal strings. The trusted writer must set companyId, active status, depositVerified after settlement and serviceEndsAt as a BSON date or explicit null for ongoing service. Propagate termination and revocation to every affected membership. Never let a portal user set these fields.

Use the portal auth service's readOverview method to bind [createPortalReader](../../packages/crm/server/portal-access.js) to a read-only database and a server session resolver. Only the agreement ID comes from the request. Return a generic denial for a null result. The overview returns published titles and IDs only. Reauthorise every file download and write separately. No HTTP routes or live provider are connected yet.

Run `npm test -- packages/crm` against disposable MongoDB. The [reader fixtures](../../packages/crm/server/portal-access.test.js) simulate identities and the [authentication suite](../../packages/crm/server/auth.test.js) exercises signed test tokens and database sessions. Add live provider sandbox, invitation and database privilege tests before release.

## Acceptance and verification

Simulate a CRM outage and replay the queue twice. Expect one opportunity and accurate history. Verify no guest link grants portal rights, revoked users lose access and both recovery targets hold.

Apply the [security checks](security.md) and record results in the [tracker](README.md).
