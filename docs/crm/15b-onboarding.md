# Phase 15B · Client access and onboarding

## Release boundary

Keep the two-account pilot and owner Google MFA intact. Ship the new paths disabled. Do not send customer mail, enable public signup, start billing, change existing memberships or enable backups during deployment.

## Delivery plan

1. Extend `packages/crm/server/auth.js`, deployment wiring and the Auth0 Actions. Bind Google and Microsoft to explicitly configured connections, require a verified address and a fresh second factor on the same login, and reject wrong providers, stale proof, password fallback and setup tokens. Retain the existing passkey path. Allow first-time passkey registration only for invited addresses.
2. Update the portal entry forms and handler to accept a single-use invitation via POST, provide sign-in choices and show onboarding progress. Never put codes in links or analytics.
3. Extend `client-area.js`, project controls and expiry handling. Check the signed agreement and matched deposit at issue and redemption. Require owner confirmation, audit changes, replace expired codes and support multiple contacts without giving additional readers access to private files, tickets or decisions. Provide a read-only preview. Withdrawal must invalidate old sessions even after reissue.
4. Use the existing Mailgun transport for approved welcome messages and a single optional reminder. Keep the manual channel available. Never log a code or store its plaintext. Failed delivery needs review.
5. Run simulated identity, database, negative authorisation and email tests. Build and deploy with the current pilot limits. Check signed-out routes and production build versions.

## Manual checks before opening access

Confirm provider applications and MFA availability, the recovery verifier, mail approval, privacy terms and the first pilot agreement. Rehearse each sign-in method, denied cases, contact removal and reactivation with fictional accounts first. Disable new access if any isolation or identity test fails. Never infer provider support from a successful build.

## Operator record · 22 December 2026

The EU development dashboard showed 17 trial days remaining, Google development keys and the authenticator app option marked Pro MFA. Custom MFA selection and OTP were off. Auth0 version 10 still protects the two fictional companies. No plan change, provider secret, customer invitation or switch to live identities is part of this code release.

### Provider setup after the plan decision

1. Confirm a plan supporting custom MFA challenges and Microsoft Entra with the intended external organisations. Configure dedicated Google and Entra apps for portal sign-in only. Use the exact Auth0 callback shown for each connection. Verify the actual work email and issuer with each organisation. If verified email evidence is absent, stop. Never substitute a profile name, alias or unverified Microsoft email. Do not reuse CRM owner or Calendar credentials.
2. In a controlled test, enable authenticator OTP and custom MFA selection. Configure matching connection names in the private CRM and both Auth0 login Actions using `PORTAL_CONNECTION_GOOGLE` and `PORTAL_CONNECTION_MICROSOFT`. Set `PORTAL_CLIENT_ID` in both Actions. Deploy [challenge](../../scripts/portal-work-mfa.cjs) immediately before [proof](../../scripts/portal-auth0.cjs) in Post Login. The latter replaces the previous proof Action. Require an interactive login, exact callback, verified email and a fresh OTP event in the same transaction. Enrolment without that evidence requires another sign-in. Confirm the event fields in the tenant before rollout. Unsupported evidence must deny access. See [Auth0 MFA execution order](https://support.auth0.com/center/s/article/event-authentication-methods-not-updating-after-MFA).
3. For first-time passkeys, configure a dedicated Auth0 database offering passkey-first signup and verified work email. Keep public registration disabled on the existing pilot. Bind [the registration guard](../../scripts/portal-registration.cjs) to Pre User Registration before permitting signup in the dedicated connection. Use matching `PORTAL_CONNECTION_REGISTER` and a dedicated random `PORTAL_REGISTRATION_SECRET` of at least 40 characters in the guard and private CRM. Include `PORTAL_CLIENT_ID` in the guard. Verify only the intended connection is affected. The guard checks for a current invitation and an outstanding registration attempt. It cannot grant membership. Test wrong address, expiry, cancellation, first signup, email verification and returning passkey. Confirm account recovery cannot bypass the verification process.
4. The hosted pilot ignores these connections. Rehearse on isolated fictional data using the live handler with payment fixtures and test mail transport. Never enable live mode on real data for a rehearsal. Follow [release sign-off](15-release-signoff.md) before cutover. Keep `PORTAL_MAIL` unset until approved. Set it to `enabled` only with the CRM Mailgun credential. The scheduled worker may send one explicitly approved reminder after 12 hours, while at least one hour remains. A delivery marked for review needs manual inspection before replacement.
5. To roll back, disable portal mail and remove the new connection settings. Disable the new registration connection before unbinding its guard. Restore Auth0 version 10 for the passkey-only pilot. Follow the live shutdown procedure if real identities have been added.

### Owner workflow

From the signed project, confirm the work address and choose **Create project and email invitation** after the deposit matches. Alternatively open the internal checklist first and use **Manage contacts**. Send one invitation at a time. Each new code supersedes the previous pending one. A single-use 22-character code is pasted on the portal and expires after 24 hours. Existing 64-character codes remain valid until expiry.

The primary contact handles inputs, decisions, downloads and private support. Up to nine additional readers see published lists, including document and ticket titles. Review all titles before publication. Each identity can belong to one project. Check each preview, remove individual readers or withdraw the entire project. Withdrawal removes published updates and bindings. It is not a reversible pause. Identity verification, credential revocation and reissue for recovery remain manual.
