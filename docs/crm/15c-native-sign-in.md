# Phase 15C · Client sign-in on our own website

**Superseded by [Phase 15D](15d-pipeline.md).** The previous two users and provider application have been deleted. The following migration notes are historical. Do not use the old setup or rollback instructions.

Status — implemented for a two-company pilot. Keep Auth0 until both hosted journeys, recovery and a controlled invitation have passed. No Auth0 changes or paid features are needed. Mailgun delivery, MongoDB storage and Vercel usage still apply. Owner Google MFA is separate. Backups remain deferred.

## Pilot checklist

- [x] Deployable alongside the existing portal. The new page at /portal/device accepts first setup only from a current Auth0 test session mapped to North Quay Studio or Cedar Works. No client record lookup or email in pilot mode.
- [x] Local tests cover both company passkeys, invitation and email proof, password plus an authenticator, replay, suspension and recovery. Offline Chrome uses virtual devices. Run node scripts/portal-device-check.mjs and node scripts/crm-interface-check.mjs.
- [ ] Run node scripts/crm-release-check.mjs after both Vercel projects deploy. Verify the private page, no unauthenticated enrolment, cross-origin rejection and device verification requirement.
- [ ] William signs into /portal with the existing North Quay test account. Choose Set up the new test login, Set up test login, then Create a passkey. The setup closes the original portal session. Sign in again at /portal/device using the new passkey, refresh, check North Quay only, then sign out and check Back.
- [ ] Repeat with the Cedar Works test account. Use Prefer an authenticator app, choose a unique password, scan the private QR code and confirm. Wait for the next code to sign in with test name cedar. Confirm only Cedar Works. Add a passkey, confirm the session ends, then test the new device and sign out everywhere.
- [ ] Verify an owner-approved controlled email invitation and recovery with no real project data before opening client access. Confirm the recovery contact, retention policy and privacy text. Do not repurpose pilot accounts as client accounts.

## Responsibilities and controls

- packages/crm/server/native-auth.js uses SimpleWebAuthn, discoverable credentials with user verification for www.william-purnell.com only, or a 15–256 character password hashed with scrypt and mandatory six-digit TOTP. Authenticator secrets use AES-GCM with a per-record nonce and subject binding. QR generation stays local. Use a current browser with WebAuthn JSON support.
- apps/crm/app/portal/device serves the no-store page and same-origin JSON actions. An approved 24-hour CRM invitation, a separate one-use email check and a final transactional recheck of the invitation, agreement and payment precede live access. One active project per work address. Owner approvals and reader restrictions stay in force.
- The portal auth database contains device_pilot, device_live, device_flows and device_audit. The existing restricted portal runtime creates indexes on first use. Five-minute steps, request limits and sessions have TTL indexes. Server checks enforce 30 minutes idle and eight hours absolute. Audit events expire after 90 days. Credential changes require a sign-in within five minutes and invalidate all sessions. Live cleanup checks up to 25 older credentials per scheduler run against retained membership bindings. The test collections stay separate.
- Manage contacts in the CRM to suspend a single sign-in. This cancels pending project invitations. Call a previously verified number, verify the authorised contact and check mailbox security. Issue the replacement code to the same address and share it privately by phone. Recovery retains the member ID and documents while replacing the login binding. Never recover solely by email. Withdraw or remove access if the person has left.
- PORTAL_NATIVE_KEY is a sensitive 32-byte random hex value in private Vercel production settings only. Do not rotate casually. Account lookups, authenticator data and sessions depend on it. No secrets belong in logs, URLs, screenshots or Git.

## Cutover and rollback

Keep PORTAL_NATIVE_LIVE unset during the pilot. The existing test flags, both distinct pins and the native key enable only the fictional pilot. Remove the native key from the deployment environment and redeploy to hide the pilot if necessary, retaining the same key securely if reactivation is needed. Never delete Auth0 for rollback.

After sign-off only, configure a separate controlled rollout with the native live switch enabled, test sign-in disabled, both pins removed, PORTAL_LIVE and PORTAL_MAIL enabled, and the private mail and billing settings verified. This changes /portal to the native flow. Use fresh invitations. Old Auth0 passkeys cannot be copied. Pause access by disabling live access and mail before investigating failures. Do not switch active client identities to a different provider automatically. Retire the test records and Auth0 configuration only after explicit approval and completed checks.
