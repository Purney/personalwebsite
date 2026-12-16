# Phase 5 · release and recovery

## Current release · 16 December 2026

The production website sender was activated after explicit approval. Both website switches below are already enabled. Backups are deferred by owner choice. The existing isolated rehearsal is not a production backup. Review the first real event in the private dashboard and confirm receipt of the generic owner alert. The five-minute schedules are separate, with a single alert attempted per notification run.

Git pushes to main deploy both projects. Do not copy the older staged shell. The private CRM accepts signed events, has the owner-only mail worker scheduled every five minutes and has no demo settings. The production sender requires both `CRM_SYNC_ENABLED=true` and `CRM_ENQUIRIES_ENABLED=true` on the website project followed by a deployment. The two production projects already share the signed event secret. Never copy credentials to preview. Check the latest tracker before enabling.

At cutover, verify the website deployment is promoted and the new privacy wording is live. Check the first authorised booking or enquiry in the source queue, owner dashboard and inbox. Allow separate five-minute worker cycles. Check the matching Mailgun delivery to the owner. Keep approval-based prospect mail separate. If delivery is ambiguous, inspect the provider record before retrying. Stop intake on the website first if rollback is needed. Pause alerts in the owner dashboard and preserve the queue.

The provisional manual review must cover each unsuccessful prospect three calendar months after the last genuine contact. Never infer an outcome from cancelled calls or inbox reads. Review other opportunities, paying-client history and shared contact links before deletion. Do not give the dashboard delete permission. Recovery testing still needs an independent encrypted archive and verified restore with separate key custody.

## Production checkpoint · 15 December 2026

The first five storage steps below are provisioned. Will confirmed the live dashboard and Atlas confirmed a session for the pinned account. Live expiry, logout and revocation testing remain open. Both runtime roles were verified against Atlas. The migration user was revoked after setup. Recreate a short-lived setup account only when needed. The shared project network rule remains in place. No booking permissions changed.

The private Vercel project william-purnell-crm serves deployment `dpl_72ih7c1W17Aue3djrADmwubh7gsX`. For this owner-only release, stage handlers, screen, dashboard, workspace, root and auth routes in .vercel/crm-owner/app. Copy auth, deployment, inbox, invitations, portal-access, records and setup from packages/crm/server into the staging server directory. Adjust the staged workspace imports to ../server/. Use the private CRM project link, Next configuration and shell dependencies plus the locked mongodb version. Never copy environment files. Exclude API workers. Verify the staging file list and project link before deploying. The original isolated shell remains available for rollback. Do not enable sync or mail on this release.

## Codex · prepare private storage

1. Use the existing booking cluster as approved. Keep the booking identity restricted to wp_booking_production. The shared all-IP rule and shared capacity are risks. Review network restrictions periodically. Require TLS, independent random credentials and restricted database roles.
2. Create crm_auth_production and crm_records_production with separate users. Auth needs find on identities and find, insert, update and remove on login_attempts, login_limits and sessions. Records needs find and insert on activities, insert on audit, find and insert on contacts and companies, and find, insert and update on match_locks, opportunities, inbox and preferences. No database administration for either user. Use separate short-lived migration credentials for collection creation, indexes and provisioning. Precreate match_locks before live traffic. No portal permissions.
3. Keep CRM_AUTH_DB, CRM_RECORDS_DB and the respective _URI variables in ignored apps/crm/.env.local and the private project only. Keep CRM_AUTH_MIGRATION_URI and CRM_RECORDS_MIGRATION_URI in ignored .env.crm-migration.local only. Follow [owner sign-in](05b-auth.md) and confirm the fingerprint before owner provisioning.
4. Validate with `npm run auth:setup -- records --check` and the crm equivalent. These only check local configuration. After confirming the target and permissions, repeat with --apply using migration credentials. Verify actual runtime privileges, denied cross-database reads and denied updates to history with synthetic fixtures. Revoke migration access. Never reuse MONGODB_URI for CRM.
5. Build the private project from apps/crm including packages/crm/server and mongodb. The isolated enrolment package omits these. Verify the www rewrite preserves cookies, Origin and form submissions. Enable CRM_WORKSPACE_ENABLED only after owner binding and access checks. Test expiry, logout, revocation, direct upstream access and private cache headers. Keep portal closed.

## Codex · controlled rollout

- Deploy the private receiver first. Set independent CRM_SYNC_SECRET of at least 32 random characters on both production servers, then enable CRM_SYNC_ENABLED on the receiver. Confirm the direct /api/events endpoint accepts signed synthetic events and rejects stale or unsigned requests. Do not disable deployment protection to get around a failed check.
- Only after the [privacy and recovery gates](05-privacy.md) pass and Will approves activation, enable the website sender last. Run booking initialisation with sync enabled to create the enquiry TTL index before accepting enquiries. Booking saves append queue metadata. The booking cron retries delivery after scheduling jobs. Enquiries queue after owner email delivery and expire after 30 days. Existing booking retention still applies. Review pending entries before expiry. Only bookings marked crmEligible at creation can sync. Contact enquiries additionally require CRM_ENQUIRIES_ENABLED=true. Existing bookings remain excluded after changes and reminders.
- The feed carries name, email, supplied company, service, event ID, revision, appointment time and event type. Preparation sends completion status only. Answers, meeting links, messages and management links stay outside the feed. Do not import historic records or add answer storage without review.
- Check delivery errors at five attempts and every 24 thereafter. Monitor cron health and oldest pending items separately. Reconcile failed enquiry writes against the business inbox. Resolve configuration failures and let retries drain. Never clear pending events as a shortcut. On rollback disable the website sender first, pause notification scheduling and disable workspace access if needed. Preserve queues for reconciliation.
- Optional alerts start off. Use a restricted CRM_MAILGUN_KEY for the existing EU sending domain and an independent private CRON_SECRET of at least 32 random characters. Schedule authenticated GET /api/notifications in the CRM project only after approval and a test send. Each invocation claims at most one item. Compare review items with provider delivery records before deliberately requeueing any confirmed failure. Check unread items in the CRM even when email fails.

## Will · manual gates

- Completed Atlas sign-in and fingerprint confirmation. Next sign in to the deployed workspace and verify logout. Do not share passwords, one-time codes or cookies.
- Confirm retention, purposes, privacy notice, deletion process and backup location before live customer data. Confirm alert cadence and approve the first real email. Review shared-origin risks with the website before opening the dashboard.
- Confirm owner recovery and test access after a lost device. Choose and verify a client passkey provider before invitations. Portal access remains gated by a settled deposit and approved recipient.

## Recovery evidence

The [synthetic test](../../packages/crm/server/phase5.test.js) uses [recovery.js](../../packages/crm/server/recovery.js) to encrypt a consistent snapshot of eight collections, authenticate it and restore to an empty local rehearsal database. It rejects altered archives, wrong keys and reused targets. It excludes authentication collections, disables mail and holds pending messages for review. Pilot limit 16 MiB. The production runtime deliberately cannot export audit history. Use an isolated read-only backup identity with independently protected keys. Production backups and the 24-hour recovery targets are unverified.

1. Configure independently protected encrypted backups more often than daily. Record the last successful backup time and monitor failures. Include Drive and protected configuration in the recovery plan.
2. With workers and outbound mail disabled, restore into an isolated environment. Record simulated incident and recovery times. Exclude sessions, challenge tokens and invitations. Reapply revocations and deletions before granting access.
3. Verify indexes, record counts, links, access restrictions and audit continuity. Reconcile pending website events and mail against source records before restarting. Check document permissions and any connected billing records independently.
4. Record measured data loss and elapsed recovery time in the tracker without personal data. Both must be within 24 hours. Repeat after major storage changes.
