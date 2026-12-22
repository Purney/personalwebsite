# Phase 15D · From discovery to support

## Outcome and order

1. Replace the hosted portal login with the native invitation flow. Remove the two historic test identities, provider app, credentials, callbacks and owner probe. Preserve Google owner MFA.
2. Use one isolated invitation for a fictional drawing search project. Use the real activation, mailbox verification and MFA screens. No billing, live data, public signup or real client invitations. Send once after deployment checks.
3. In apps/crm/app/pipeline.js derive a single owner action from the latest available evidence. Use it in the dashboard, brief, quote and project. Keep existing approval forms and deep-link into the relevant section. Missing payment evidence must lead to review. Never infer settlement from a won deal.
4. In portal/client.js lead with the action the client can take. Prioritise a pending demo decision, requested inputs, review status, work in progress, support or document access. Show progress only for known milestones or counts. Retain reader and offboarding restrictions. Keep secondary controls available without duplicating the task list.
5. Check links, role boundaries, expired invitations, replay, both sign-in methods, mobile and desktop layouts, owner MFA and the deployed site. William completes mailbox verification and device approval privately.

## Decisions

Use existing forms for approval, manual signatures, payment and release. Use a calendar draft for demo scheduling only when a demo is due. Opening a draft never sends an invitation. Clients see published information and explicit requests only. Hide irrelevant panels and avoid percentages based on guesses. No backups in scope.

## Release record

- Removed both test users and the portal application from the EU directory. Removed the provider settings in private Vercel production. The administrator account and default application remain separate. Old passkeys may remain on individual devices.
- The private PORTAL_PREVIEW setting binds a single mailbox and invitation digest to a fictional workspace. Its initial build removes the previous isolated credentials and starts a 24-hour invitation window. Redeployment does not extend that time. Send the same welcome template as client onboarding once the website and CRM are ready. Opening the message does not consume access.
- The preview stores task completion without submission text. Mailbox verification, sign-in, device controls and logout use the native code. Client sign-up stays closed to other mailboxes. Live records require a separate release with PORTAL_PREVIEW removed, PORTAL_TEST_SIGNIN disabled, PORTAL_NATIVE_LIVE, PORTAL_LIVE and PORTAL_MAIL enabled, and the client launch checks complete.
- Verify with the CRM suite, scoped lint, both builds, scripts/portal-device-check.mjs, scripts/crm-interface-check.mjs and scripts/crm-release-check.mjs. The private owner checklist records hosted delivery and remaining personal checks.
