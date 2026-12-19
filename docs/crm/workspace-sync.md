# Google Workspace activation

The dedicated desktop client is William Purnell CRM Support and Files. The Picker key is restricted to Google Picker API and `http://127.0.0.1:48193/*`. Keep the helper on this exact loopback port. Cloud configuration alone does not activate the worker.

The five-minute owner notification cron runs this integration only in production with CRM_WORKSPACE_SYNC=true. Keep the Calendar and owner login grants separate.

1. In William Purnell Bookings enable Gmail API, Drive API and Google Picker API. Create a dedicated desktop OAuth client and a Picker-only browser key restricted to the loopback origin. Keep credentials outside Git.
2. Set CRM_SUPPORT_LABEL, CRM_DRIVE_ROOT and CRM_DRIVE_PARENT in the setup process to the verified business IDs already configured in private production. Set CRM_PICKER_KEY locally. Verify `git check-ignore .env.crm-workspace.local` before running `node scripts/crm-workspace-authorise.mjs <desktop-client-json>`.
3. Use the business identity to approve gmail.metadata and drive.file. Select only CRM Client Files in Picker. The ten-minute loopback helper checks the label, owner and private root before writing a new ignored settings file. Never share the consent URL or tokens.
4. Verify a token refresh, label and root without writing client records. Install the three generated values as sensitive production settings on william-purnell-crm. Enable CRM_WORKSPACE_SYNC and redeploy. Disable the flag and redeploy to stop. Preserve the existing scheduler and Mailgun settings.
5. Check Business overview → Support queue. Label incoming messages CRM Support. The app checks 15 entries per page and reads sender, subject, labels, date and ID only. The grant allows wider mailbox metadata. A unique active project gets a draft. Confirm the sender and deadline or discard the draft. Unmatched mail remains in Gmail with only a hashed reference, review flag and timestamp recorded. The manual count is cumulative. No email is sent or modified.
6. For a started project with a reconciled signed deposit, verify one unshared folder beneath the approved root. The worker reserves an opaque ID for retries, processes one eligible folder per run and verifies ownership at creation. Check permissions before uploading documents. No invitation or file sharing occurs.
