# Client access · Phase 5B

## Phase 15 · Proposed Auth0 pilot

### Protected hosted device test · 17 December 2026

**Cedar Works preflight** — Auth0 recorded successful email verification and password change on the second test identity. No device credential was present at preflight. Tests confirmed both accounts reject setup-only evidence, including an ambiguous token containing both setup and passkey claims. Require a fresh passkey sign-in after device registration. Check Cedar Works remains visible after refresh, then sign out and verify Back and reload require authentication.

**Independent portal** — Will confirmed North Quay Studio survived refresh. Sign out returned to the passkey page in Chrome. Back and refresh both kept the project closed. The EU directory now contains the approved second test identity. Verification and password setup messages reached the business inbox. The separate Cedar Works binding requires verified email and passkey proof. Removing `PORTAL_CEDAR_PIN` and redeploying disables that identity. Confirm Cedar Works appears without North Quay items and repeat logout before completing the two-account test.

**Device test passed** — Will confirmed North Quay Studio appeared after the fresh passkey login on deployment 6250f60. The temporary fixture writer was revoked early in Atlas. This proves the private preview flow only. A separate client login, logout and a second controlled identity remain to be tested.

**Invitation lifecycle** — The server can now withdraw a pending invitation by its individual ID. A withdrawn link cannot finish an in-progress sign-in. A replacement gets its own ID and expires within 24 hours or at service end, whichever comes first. This server operation is separate from revoking an existing membership. Owner controls and delivery are still disconnected.

**Private preview** — Sign in to the owner CRM, open `/crm/auth/passkey` and use the approved test passkey. A successful one-use check should show North Quay Studio with four published panels. Refreshing should close the view. This exercises the published data reader without issuing a client session. Document names are illustrative and no downloads, uploads or support actions are enabled.

**Hosted database check passed · 17 December 2026** — Build 4adb9d9 verified the runtime roles and loaded two fictional companies in `pilot_portal_*` collections. The regular reader returned the four expected published items per company, rejected cross-company reads in both directions and excluded drafts. The six-hour setup user was scoped to the published database. Removed `PORTAL_FIXTURE_URI` from Vercel and removed the one-time build hook. Never promote fictional deposits or memberships to live records. Will subsequently confirmed the preview.

**Verified returning sign-in · 17 December 2026, 20:23:35 UTC** — Auth0 recorded passkey use, Success Login and Success Exchange. The protected CRM check confirmed the pinned identity after clearing the previous Auth0 session. Both enrolment switches were off. This confirms the provider and signed passkey check. It does not prove a client membership or authorise invitations. Earlier denials used a combined error message, so their specific cause is unconfirmed.

**Earlier attempt** — The device credential was used at 20:15:15 UTC. Auth0 recorded a Post Login denial one second later. No portal session was granted. The original combined denial could not distinguish which check failed. The Action now separates eight failure reasons without storing the email, credential, token or raw methods in diagnostic text. Retry with a clean EU application session, keeping Google owner MFA intact. Confirm both the Auth0 event and CRM result before marking login verified.

**Device enrolment · 17 December 2026, 20:11 UK** — Auth0 recorded successful enrolment on the verified test account. The latest login used a password and the credential showed Never under Last Used. The owner check reported setup only. A returning passkey login is still required. Both progressive and local enrolment switches were verified off. Auth0 version 4 restored the original passkey-only Action without the temporary branch. The CRM rejects legacy setup claims even when combined with a passkey claim. Keep the owner-only test pin and callback until the device check is complete.

The owner selected a hosted test. Keep the secret in the existing private CRM production environment only. The first owner-controlled test identity exists in william-portal-clients. Auth0 confirmed the approved mailbox is verified. No passkey was present at the start of the device test. No invitation, payment, agreement or membership is attached. Keep the email address, subject and links out of Git.

1. **Verified** through Auth0. Never mark an address verified manually.

   **Hosted check deployed in 6331925.** Sign in at /crm with fresh Google MFA and visit [the passkey check](https://www.william-purnell.com/crm/auth/passkey) in that browser session. The exact route is registered as a temporary callback. The server stores a one-way pin in PORTAL_TEST_PIN and binds a five-minute challenge to the owner session. A successful result lasts 90 seconds and can be read once. No client session or membership is created. Anonymous GET returned 404. Keep this separate from the eventual client experience.

   **Client experience requirement.** A client should accept a single named invitation, verify their work address, enrol a device and return by passkey. Do not reproduce the pilot's owner sign-in or password reset in onboarding. Validate invite-only first-time passkey signup before release. Do not open public registration to achieve it.
2. **Codex** adds a pilot under the existing private CRM host, separate from the public website rewrite. Start with an owner MFA-protected POST and a single-use handoff bound to a short-lived browser cookie. Pin the test subject and EU issuer server-side. Require the pilot cookie on every route including the callback. Direct requests and other identities must fail closed. Keep owner cookies and Auth0 state separate. Do not forward the owner session to Auth0.
3. Register only the exact hosted test callback after verifying the host and guards. Use authorisation code with PKCE, nonce and state. No wildcard callbacks, local secret copies, analytics or token logging. Keep the normal public portal disabled. Use isolated fictional records with no route to production client data.
4. **Will** opens the protected test, clicks Test saved passkey, then selects Continue with a passkey without entering an email or password. Confirm on the device used for registration. Leave both enrolment switches off.
5. On a fresh login check signed passkey evidence, verified email and session age. Test two unrelated fictional memberships, unauthorised document access, logout, expiry, suspended accounts, wrong address, reused links, password fallback and reset. Email alone must never enable replacement credentials. Record only outcomes.
6. Remove pilot callbacks and test grants, revoke sessions and recheck the public 404 and owner sign-in. Client invitations require separate approval and agreement-specific payment verification.

**17 December 2026 · Private CRM deployment** — Build 929427f verified the exact Atlas runtime roles for portal_auth_runtime (readWrite on portal_auth_production) and portal_published_reader (read on portal_published_production). The separate six-hour portal_index_setup user created the four authentication and six publication indexes. The build reported both success markers. Removed PORTAL_INDEX_URI from Vercel afterwards. The original deployment retains its environment snapshot until the setup credential expires. The two runtime URIs and Auth0 client secret are sensitive production-only settings. Public routing, self-registration and invitations remain disabled. This check did not exchange an Auth0 code or enrol a device.

For a future index change, [the provisioning script](../../apps/crm/check-portal.mjs) runs only when PORTAL_INDEX_URI is present. Use a temporary identity restricted to these two databases with the pilot disabled. Remove the setting immediately after verification and deploy again.

**17 December 2026 · EU development tenant** — Removed the empty US development tenant with explicit approval. Created the EU tenant and William Purnell Client Portal regular web application. The only enabled application connection is william-portal-clients. The directory uses unique email, with public sign-ups disabled, Identifier First and passkeys active. Progressive and local enrolment prompts are off. Password support is mandatory in this directory, so the deployed Post Login Action rejects password-only evidence. Verified the editor source, applied the rule before token issuance and observed the active flow. The later device test is recorded above. No client users, invitations, paid upgrades or public routing were added.

The [Post Login Action](../../scripts/portal-auth0.cjs) uses the application ID in `PORTAL_CLIENT_ID`. The existing private CRM project hosts the restricted pilot routes. Its production settings contain the OIDC origin, EU issuer, authorisation, token and JWKS endpoints, application ID, passkey ACR and `PORTAL_PILOT_ENABLED=false`. Store the application secret only in the private CRM production settings. The test uses restricted Atlas credentials. Only the exact portal home, start, callback and logout routes are forwarded.

**Independent sign-in test** — With `PORTAL_TEST_SIGNIN=enabled` and the live portal disabled, visit [the portal](https://www.william-purnell.com/portal) without opening the CRM. Use the first test account's saved passkey. North Quay Studio should persist after refresh. Sign out, return to the portal and confirm there is no project until signing in again. The test uses a separate cookie, a 20-minute idle limit and an eight-hour absolute limit. No live membership lookup or invitation redemption is available. Remove the test sign-in flag and redeploy to close the test. Keep real access disabled during cleanup. The second inbox selection is recorded in the owner checklist.

On 22 December 2026 the EU logs showed a multiple-method rejection for North Quay and a non-passkey rejection for Cedar. The logs did not identify every method. To reach the existing dashboard use Continue with Google with the business account. Skip first-tenant setup.

The Action requires a fresh interactive passkey. For [multiple methods](https://support.auth0.com/center/s/article/detecting-passkey-usage-in-auth0-post-login-actions), only older password, MFA or passkey history and a latest passkey are allowed. Unknown methods, recovery and ambiguous ties with other methods fail closed. The CRM checks the signed passkey time against the one-use challenge and provider authentication time. Deploy the CRM before the Action. Retest North Quay with the saved passkey, then confirm Cedar enrolment separately. Never log tokens or identity details.

Keep pilot enrolment invitation-only. Keep owner Google sign-in separate. Use a controlled HTTPS test origin and two fictional companies. For the eventual www deployment, the exact callback is https://www.william-purnell.com/portal/auth/callback and the return page is https://www.william-purnell.com/portal. Never allow wildcard callbacks. Keep the website rewrite off pending the pilot.

Set the portal-only OIDC issuer, endpoints, origin, client ID and secret in private deployment settings. Select PORTAL_OIDC_PASSKEY_ACR = auth0-passkey-v1 only for this policy. Require fresh interactive login, a verified email and a signed auth_time within five minutes. Use an [Auth0 Post Login Action](https://support.auth0.com/center/s/article/detecting-passkey-usage-in-auth0-post-login-actions) scoped to the pilot client. Only after a new passkey authentication in the current transaction, [set the ID token claim](https://support.auth0.com/center/s/article/Set-ID-token-claims-using-actions) https://www.william-purnell.com/portal/authentication to auth0-passkey-v1. Never derive it from editable profile data, a previous session or a generic MFA result.

Test password fallback, email reset followed by new passkey registration, lost devices and stale SSO. If an email reset can replace a passkey without independent approval, keep access closed. Verify the trusted invitation worker, revocation, two-company isolation and logout before publishing. Current automated checks sign simulated tokens locally. The owner-gated device login passed. An independent client session still needs testing.

Will chose a work email, passkey and verified recovery. No Google account is required. The planned client address is https://william-purnell.com/portal. The bare domain redirects to www. The path returned 404 on 17 December 2026. Keep it closed until the private portal service, passkey origin, recovery and shared-origin isolation have been tested. The owner site at /crm remains restricted to Will.

## Client experience

1. After the deposit settles, Will reviews the agreement and approves a named recipient. Each colleague needs a separate invitation.
2. The recipient opens a single-use link. The proposed default expiry is 24 hours. Reissuing replaces the previous link. Opening the email alone cannot consume it.
3. A managed identity provider verifies the invited work email and enrols a passkey. The client confirms with their device, such as Windows Hello, Touch ID or a security key. Their biometric data stays on their device.
4. On return, the client selects Continue with a passkey. The portal checks the provider identity, verified address, passkey evidence and current membership. Only published content for that agreement is visible.
5. For a lost device, try a previously enrolled second passkey first. Otherwise suspend access, verify the person through the agreed company contact using a previously recorded independent channel and require Will's approval. Revoke old credentials and require a new passkey before reopening access. Email alone cannot recover access.

## Implemented locally

- [Owner issuance and privileged redemption](../../packages/crm/server/invitations.js) operate on trusted portal_eligibility records keyed by a random grant ID. Each record needs companyId, agreementId, exact email, status eligible, depositVerified true and serviceEndsAt as a date or explicit null. Recreate the grant if the recipient changes. The token is 32 random bytes. Only a digest is persisted.
- [Authentication](../../packages/crm/server/auth.js) checks a signed, provider-specific passkey authentication context and verified email before redemption. Returning accounts also need the matching issuer and immutable subject. A different subject with the same email cannot sign in as the existing client.
- Redemption writes the identity, agreement membership and redemption record in a single transaction. Use a MongoDB replica set, separate databases and one narrowly scoped provisioning client. Provision [auth indexes](../../packages/crm/server/auth.js) and [membership indexes](../../packages/crm/server/portal-indexes.js) first.
- A confirmed reversal revokes active memberships and pending grants for that agreement. Recovery suspension invalidates all sessions for the identity. These are internal operations awaiting authenticated event handlers.

## Remaining work

**Codex**

- Connect an invitation-only provider with a documented passkey policy. Set PORTAL_OIDC_PASSKEY_ACR only after verifying that password, email-code and recovery-only sessions cannot assert it. Test enrolment, returning login and recovery with two synthetic companies.
- Connect Stripe settlement and reversal events to the trusted eligibility records. Allow only the owner session to approve the recipient. Never use the hosted five-minute check as an owner session.
- Implement approved email delivery, a clean invitation landing page and same-origin POST into the login flow. Never put tokens in logs, analytics, redirects or provider requests. No invitation endpoints or email delivery are enabled yet.
- Bind the verified callback to the isolated provisioning worker. Keep the ordinary portal credential read-only for memberships. Test credential separation, session expiry, cancellation and Drive downloads before launch.
- Add audited recovery, notification and reactivation. Reverify the original identity and memberships. If the subject changes, require fresh owner approval and revoke the old access.

**Will**

- Approve the provider, recovery contact procedure and invitation wording before live use. Confirm each recipient and the agreed service scope. Review the existing client's payment history manually before an invitation.
