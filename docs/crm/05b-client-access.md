# Client access · Phase 5B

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
