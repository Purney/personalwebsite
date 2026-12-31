# Phase 5B · Private sign-in runbook

## Live owner access · Direct passkeys

Open [the owner workspace](https://www.william-purnell.com/crm) and choose **Sign in with passkey**. Use Windows Hello, or choose another device and scan the desktop QR code with the nearby iPhone. Enable Bluetooth on both devices. The browser controls the available choices. Select the CRM owner credential if prompted to choose between portal and owner keys.

### First setup or lost owner device

1. In a normal desktop window choose **Set up first passkey** and select the pinned Workspace account. If Google confirms recent MFA, use **Owner passkey** in the dashboard. Otherwise the CRM offers a five-minute setup challenge with no access to records. Choose **Create owner passkey** and approve Windows Hello.
2. When a pairing reference appears, open **Approve first CRM passkey.cmd** in the trusted Windows project folder. Enter only the reference from your own browser within ten minutes. Never approve a reference received from another person. Return to the CRM and use **Sign in with passkey**. Local approval never creates a session.
3. The approval tool uses the existing private desktop deployment configuration. It checks the active owner, identity version, application, issuer, origin and expiry and consumes exactly one pending credential in a transaction. Keep the local configuration private. There is no public approval endpoint. Preserve the permanent `owner-initial:` record. Once configured, removing a key does not reopen the initial setup path.
4. Open [Owner passkey](https://www.william-purnell.com/crm?security=manage). Name the device, choose **Create owner passkey**, then select Windows Hello or a phone. Wait for the saved confirmation. Use **Refresh list or add another passkey** to register an independent second credential.
5. To revoke a lost key, authenticate with a different registered key or fresh Google MFA. Select the removal button for that key. All sessions tied to it lose access, including sessions on other devices using the same synced credential. The current session cannot remove its own key. Remove the local credential from your password manager separately.
6. Changes require verification within five minutes. If no registered method is available, use Google MFA for recovery. No password-only, email-only or portal login can enrol an owner key.

The CRM permits up to ten keys per owner version. Preserve all durable `owner-key:` records in `login_limits` when clearing rate buckets. They contain public verification material, labels and timestamps. The original single-key record is the first slot. Incrementing the identity version invalidates existing enrolments. Each direct challenge expires after five minutes and can be submitted once. The server checks the owner binding, RP ID, origin, credential, signature, user verification and counter before issuing an owner session. Sign-in options omit device identifiers. The owner login never grants client access.

Run auth.test.js with CRM_BROWSER_TEST=true for the Chrome rehearsal. Use scripts/crm-release-check.mjs for public sign-in, origin and challenge checks. Personal device enrolment and QR approval require the owner.

Google's [security bundle](https://developers.google.com/identity/siwg/security-bundle) reports the last Google sign-in and does not support forced reauthentication. Accept a previously authenticated Google session regardless of age only when a newly issued token proves MFA for the pinned owner. The challenge expires after five minutes. The token must match the state-bound nonce and audience, be at most five minutes old and be issued within the challenge window allowing 30 seconds of clock skew. The login still uses PKCE and one-time state. A person using an unlocked browser with that Google session could re-enter the CRM without a second prompt. Lock the device and sign out of Google on shared devices.

The hosted owner workspace uses database sessions with 20 minutes idle and eight hours absolute. The historical enrolment check and the separate client passkey flow retain their original five-minute authentication checks.

## Historical owner sign-in check

The current enrolment page shows a 64-character SHA-256 fingerprint of the issuer, newline and immutable Google subject only after verification. Set CRM_OIDC_OWNER_SUBJECT to the confirmed fingerprint and CRM_OIDC_OWNER_ACR to google-mfa. Never use the raw subject or email as the binding. The Google callback includes /crm. The runtime uses CRM_GOOGLE_CLIENT_ID and CRM_GOOGLE_CLIENT_SECRET. Supply the matching OIDC configuration for migration checks.

After the first successful check, both browser modes failed during enrolment. The revised messages distinguish key or password evidence without explicit MFA. Try a password followed by a separate Google challenge. If still denied, record the exact message only. Never collect tokens. See [release steps](05-operations.md).

Will confirmed success by screenshot after enabling MFA. Google describes the [last authentication event](https://developers.google.com/identity/siwg/security-bundle) in this claim. A passkey-only event or selecting an existing session may lack the explicit mfa signal. Keep access denied if it is absent. Clients use the separate [work email and passkey flow](05b-client-access.md).

Will chose [the existing website hostname](https://www.william-purnell.com/crm) and mandatory Google Workspace MFA. The first release hosted only the sign-in check.

- Google Cloud project William Purnell Bookings, internal audience, web client William Purnell CRM. The sole redirect URI is `https://www.william-purnell.com/crm/auth/callback`. Session age and authentication strength claims are enabled. The Calendar desktop client remains separate.
- [Owner handler](../../apps/crm/app/handlers.js) uses openid and email, PKCE, nonce, state, signed Google tokens and a five-minute encrypted check cookie. It requires the verified hello account, matching hosted domain, MFA and an authentication time within five minutes. Failure or missing claims denies the check. Google lists [conditions for returning these claims](https://developers.google.com/identity/siwg/security-bundle). An internal app exemption from normal verification does not guarantee claim delivery.
- Vercel project william-purnell-crm holds CRM_GOOGLE_CLIENT_ID, CRM_GOOGLE_CLIENT_SECRET and CRM_CHECK_KEY in production only. The downloaded JSON is in the Git-ignored .env.crm-google.local. Never copy it to the public app. Keep the root Vercel link pointed at wills-freelance-website.
- The website proxies only /crm and /crm/auth/start, /crm/auth/callback and /crm/auth/logout via [Next configuration](../../next.config.mjs). The same browser origin is shared. Treat any public-site script compromise as an owner-session risk. Review CSP, third-party scripts and origin isolation again before exposing business data.
- The deployed isolated shell contains the screen, enrolment handler without the workspace import, root and auth routes only. The full local app now depends on shared server modules. Do not copy the full app into the shell. Keep the website routing change in future releases. The first release used CLI deployments, with no automatic Git link for the CRM.
- Verify from the www address in Chrome. Complete a fresh MFA challenge and confirm the verification screen, then sign out. A missing claim must never trigger a weaker fallback. Before granting access to records, independently pin the immutable Google subject, establish the database-backed session below and test revocation. The check cookie grants no access to data.

## Will · future database-backed access

1. Confirm actual Google MFA claim delivery and a secure recovery method. The local database adapter uses google-mfa as an internal policy marker for https://accounts.google.com and validates signed amr instead of treating that marker as proof.
2. Register separate web clients per deployment and environment. Restrict callbacks to the exact HTTPS origin plus /auth/callback. Disable open registration. Enrol Will and a secure recovery method. Verify the issuer and immutable subject from the provider's trusted administration tools. Never grant access by email match.
3. Store values in each private project's server secrets. Use CRM_OIDC_ or PORTAL_OIDC_ followed by ORIGIN, ISSUER, AUTHORIZATION_ENDPOINT, TOKEN_ENDPOINT, JWKS_URI, CLIENT_ID and CLIENT_SECRET. Copy pinned endpoints from trusted provider metadata. ORIGIN has no trailing slash. Set CRM_OIDC_OWNER_SUBJECT and CRM_OIDC_OWNER_ACR for the CRM only. Use separate preview identities and credentials.

## Codex · integration work remaining

1. Use a separate auth database for each deployment. Set CRM_AUTH_DB to crm_auth_local, crm_auth_preview or crm_auth_production and CRM_AUTH_URI in apps/crm/.env.local, with CRM_AUTH_MIGRATION_URI in the ignored .env.crm-migration.local. Use corresponding portal names for the separate portal. Run `npm run auth:setup -- crm --check` for local validation and `npm run auth:setup -- crm --apply` only against an approved Atlas target. Runtime needs read-only identities and read/write login_attempts, login_limits and sessions. Keep the portal overview database read-only on the three published access collections. Test database-level denial of other collections.
2. Provision identities through a separate privileged workflow. Store _id as a random 32-character lowercase hexadecimal string, issuer, subject, active as a boolean and version starting at 1. Increment version on suspension, recovery or global logout. Disable identities and delete sessions immediately on revocation. Client enrolment requires the phase 10 invite and deposit checks. Never accept role or subject from a request.
3. Use [deploymentAuth](../../packages/crm/server/deployment.js) with a fixed app name and trusted database. Wire POST /auth/start, GET /auth/callback and POST /auth/logout to start, finish and logout. Pass the original Request and preserve all Set-Cookie headers. Enforce trusted deployment hosts, rate limits, generic errors and no-store on private responses. Exclude callback query strings, cookies and provider payloads from logs. No analytics on private pages.
4. Check resolveOwner on each CRM operation. For clients use readOverview with the server-selected read-only database. Protect every future mutation independently with authorisation, CSRF checks and fresh authentication for sensitive changes. Local logout ends the app session. Check provider logout and recovery behaviour separately.
5. Rehearse login with two test accounts in a provider sandbox. Verify the actual acr and auth_time claims, denial after recovery, blocked account behaviour, stale cookies, application separation, protected downloads and session expiry. Confirm browser cookie handling and database permissions before enabling any live access.

## Current policy and tests

The [OpenID client](https://github.com/panva/openid-client) validates the code exchange and signed ID token. The application requests only openid and requires a single matching audience. Login transactions expire in five minutes. The live Workspace policy above applies to Google owner sessions. Other providers require recent authentication. Opaque host-only cookies carry random tokens. MongoDB stores their digests. Sessions have a proposed 20-minute idle and eight-hour absolute limit, enforced during use independently of database cleanup. See [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

Run `npm test -- packages/crm` for local checks. Test keys, provider responses and identities are synthetic. No identity provider account or Vercel secret is needed.
