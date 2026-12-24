# Phase 16 · Security hardening

## Release scope

The owner must be able to manage BACS without putting a readable bank destination in the records database. Preserve manual approval, existing external invoices, client isolation and the current Google and portal login flows. No backups, real billing tests, invitations or changes to existing balances are part of this release.

### Billing

- `packages/crm/server/bank-security.js` encrypts the destination with AES-256-GCM, a fresh 96-bit nonce and context binding. The last four digits remain available for confirmation. The production-only Vercel variable `CRM_BACS_KEY` is sensitive. Keep it out of source control, local exports, logs and support tickets. Removing or replacing it will prevent decryption and invalidate billing checks.
- The records identity has find and insert on activities and insert only on audit. Setup writes the encrypted record, a keyed fingerprint and a unique audit entry in one transaction. There is no edit or reset button. Masked views check integrity without decrypting. Full printable views require an audit insert. Exported PDFs include the full bank details.
- `bank.js`, `bacs.js` and `stripe-live.js` bind new project invoices, partial receipts and reversals to successive keyed fingerprints. Newer revisions invalidate older snapshots. Invalid project evidence cannot satisfy the paid-project gate. Imported external invoices remain manual accounting entries. Reconcile totals against bank statements before acting on a discrepancy.
- The existing five-minute notification job checks for setup, failed verification and unusual volume. The owner gets a generic email, with no bank or customer details. Ten successful full invoice views in a fixed ten-minute bucket trigger a review if seen on a scheduled check. Repeat alerts are limited to daily after success. Failed sends can retry after an hour. This is periodic monitoring and cannot guarantee immediate detection.

### Authentication and application review

- `auth.js`, `owner-keys.js` and the CRM routes require MFA within five minutes for payment changes, invoice display, Stripe approval and checkout link display, client access grants, invitations and PDF publishing. The owner passkey prompt binds to the current session and allows only specific CRM return destinations. Reconfirm any unsaved form after verification. Suspension remains available immediately.
- Reviewed portal session expiry, one-use challenges, verification on sensitive changes, project membership and document checks. PDF delivery checks private Drive permissions, expected folder, size, checksum and current membership. This does not scan PDFs for malicious content.
- Reviewed booking, contact, CRM intake, Google, Mailgun, Stripe and Fathom boundaries. Public and private form reads have size limits. Contact responses disable caching. Public pages restrict embedding, base URLs and plugins. Private pages retain their stricter policies. Sensitive environment files and debug logs are excluded from deployment uploads.
- Production dependencies use the root lockfile, including the CRM install. Recheck with `npm audit --omit=dev`. Run the source suite excluding ignored Vercel copies with CRM_BROWSER_TEST enabled, scoped ESLint, both builds and `node scripts/crm-release-check.mjs` after deployment. Use fictional data for altered destination, wrong key, replay, receipt reversal, access isolation and notification tests.

## Owner checks and remaining risk

1. Open Payments on a trusted device. Verify with your registered owner passkey if prompted. Compare the details with your own business banking app before locking the destination. The CRM cannot confirm account ownership. Confirm the masked ending and security email. Do not send credentials or bank details in chat.
2. For an unexpected alert, stop sharing invoices, secure the owner and deployment accounts, preserve audit evidence and check recent invoices through a trusted channel. Verify the original bank details independently. Never bypass a failed integrity check. Do not roll back to a plaintext writer or replace the key in place.
3. Protect GitHub, Vercel, Atlas, business email, Drive and Stripe administrators with MFA, review collaborators and remove obsolete credentials following a staged cutover. Production runtime access or control of the deployment pipeline can defeat application-level protections. Review the shared browser origin and shared server runtime before adding third-party scripts or additional administrators.
4. Atlas was previously configured for all source IPs. Confirm the live rule and arrange trusted outbound addresses before narrowing it. An uncoordinated change could interrupt bookings and authentication. No network change or paid service was enabled here.
5. Continue reviewing due unsuccessful prospects and verifying deletion across connected systems. A scheduled review is not evidence of erasure. Financial retention and document access are separate. Backups remain deferred by request.

This is a defensive implementation and source review. It does not establish formal compliance, complete coverage of privileged access or independent penetration testing.
