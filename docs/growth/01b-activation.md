# Phase 1B · Activation and operations

[Plan](01b-native-booking.md) · [Progress](README.md) · 13 December 2026

**Disabled by default.** Until you enable native booking, the detail page continues to use the existing event and the other journeys retain their Phase 1 alternatives. Do not reuse one Calendly URL across the three settings. See the [evidence log](README.md#evidence-log) before provisioning resources.

## Local interactive test

In the Git-ignored `.env.development.local`, set `BOOKING_SANDBOX=true`. Set `NEXT_PUBLIC_NATIVE_BOOKING=true` there too if it is not already enabled in `.env.local`. Start `npm run dev` and open [general](http://localhost:3000/book/general), [audit](http://localhost:3000/book/audit) or [detail](http://localhost:3000/book/detail). Use localhost and check for the **Local test only** notice before submitting sample details. Select **Manage test booking** after confirmation to change or cancel the test call.

The sandbox uses the scheduling rules with an empty calendar and in-memory reservations. Restarting the server clears them. It skips Google, MongoDB, email, CAPTCHA and the confirmation analytics event. It does not simulate the contact form or reminders. To leave sandbox mode, remove the sandbox setting and restart. Without full provider configuration the native API then returns 503 by design.

For **real calendar availability with simulated bookings**, stop the development server and run `npm run dev:booking` instead. Open localhost and look for “Times reflect Google Calendar availability.” This uses the Google credentials from .env.booking.local to read free/busy information for hello@william-purnell.com. The sandbox keeps test reservations in memory and does not write events, send invitations or query production MongoDB. Never share the development server.

For the automated browser check, leave the dev server running on port 3000 and run these commands in a second PowerShell window.

```powershell
$env:BOOKING_SANDBOX = 'true'
npx playwright test e2e/booking-sandbox.spec.js --reporter=list
```

## 1 · Will — confirm operating rules

- [ ] Confirm that hello@william-purnell.com is the primary Google Calendar identifier and can create Google Meet conferences and invite external guests. Use the booking links to change appointments. Edits made directly in Google Calendar require manual reconciliation.
- [x] Will confirmed the [time policy](../../lib/scheduling/times.js). Offer weekday starts every 30 minutes from 09:00 through 18:30 London time immediately, with no extra buffer. Only the advance booking window changes at midnight London time on 1 January 2027. Until then, use 28 days. From that point, new bookings and moves may start up to seven days after the request. Existing confirmed appointments remain valid.
- [ ] Mark holidays and breaks busy on hello@william-purnell.com. Only this calendar is queried. Busy events block overlapping slots without counting towards the daily cap. Both schedules use 30-minute calls, a minimum of 24 hours’ notice and a maximum of four website bookings per London day across services.
- [ ] Review the [privacy text](../../app/privacy/page.js) and processors. Topics appear in the Google invitation. Booking records normally expire 30 days after the appointment through scheduled cleanup. Provider copies, backups and records under review need separate retention decisions.

## 2 · MongoDB

- [x] The free bookings cluster in AWS Ireland has distinct wp_booking_preview and wp_booking_production databases and users. Transactions, cross-database denials and concurrent reservation handling were verified. Keep the two Git-ignored .env.booking.preview.local and .env.booking.production.local files separate.
- [ ] Confirm backup and recovery arrangements before accepting real bookings. Will approved 0.0.0.0/0 for dynamic Vercel outbound traffic. This allows connection attempts from any IPv4 source. Keep TLS and separate random credentials, monitor access and narrow the rule if fixed outbound addresses become available.
- [ ] In the host secret manager set MONGODB_URI to the private connection string and MONGODB_DB to the database name. Grant the application readWrite only on that dedicated database. Do not expose database credentials to the browser. The driver reuses a connection pool in each running instance.
- [ ] The first booking or authorised worker request initialises the collections and indexes via [store.js](../../lib/scheduling/store.js). Verify discovery_calls has the unique sparse reserved_times index, delivery_queue and retention indexes. Verify discovery_limits has an expiry index and discovery_locks contains the shared organiser document. Keep these indexes and the lock document in place. There is no SQL setup step.
- [ ] Exercise concurrent requests in preview. The transaction touches one organiser document to serialise the capacity check. Both slots are indexed during a move. Test that a cancelled slot becomes available and an expired worker cannot overwrite a newer claim. Check the worker's database cleanup for completed calls older than 30 days. Review and exhausted retry records require manual attention.
- [ ] If any separate installation used the old adapter, reconcile active records and reminders before cutover. Do not operate two reminder workers against different copies.

[MongoDB Node driver transactions](https://www.mongodb.com/docs/drivers/node/current/crud/transactions/)

## 3 · Connect Google

**Business calendar verified locally on 14 December 2026.** Token renewal, availability and owner access passed for hello@william-purnell.com. Skip steps 1 and 5 for this setup. The existing .env.booking.local contains the business credentials. Keep it private and run the helper for a separate preview owner from a different working directory using the absolute path to the script. Keep preview and production secrets separate. Meet creation, guest invitations and reminder delivery still need controlled testing.

**Existing project** · The [william-purnell-bookings project](https://console.cloud.google.com/auth/clients?project=william-purnell-bookings) has Calendar API enabled, an internal audience and a Desktop client named William Purnell Bookings Calendar. Reuse this client. Only members of the organisation can authorise a calendar. Visitors booking a call do not need access to the Cloud project. Step 1 below is for recreating the configuration if ever needed.

1. In [Google Cloud](https://console.cloud.google.com/), enable the Google Calendar API. Configure the consent screen for the account and create a **Desktop app** OAuth client for the local setup helper. Keep the downloaded client JSON outside the repository. For production, check token lifetime and consent publishing status. External testing grants may expire. [Google OAuth guidance](https://developers.google.com/identity/protocols/oauth2/native-app).
2. Use a dedicated test owner for preview and a separate authorisation for production. In PowerShell at the repository root use Node 24. Substitute the actual test calendar email and downloaded file path.

```powershell
$env:BOOKING_CALENDAR_ID = 'your-test-calendar@example.org'
node scripts/calendar-authorise.mjs 'C:\private\calendar-client.json'
```

3. Open the printed Google URL on the same machine within five minutes. Check the account before consenting. The helper requests calendar.freebusy and calendar.events.owned, including permission to manage events on calendars that account owns. The server limits its own requests to the configured calendar. The local listener uses a loopback callback, state and PKCE. No public OAuth callback is required.
4. The helper creates **.env.booking.local** once, without printing credentials. This file is Git-ignored and is not automatically loaded by Next.js. Copy its five values to the corresponding secret manager without the enclosing quotes. Keep the file and downloaded JSON private. Remove the local copies securely once stored. Never paste values into chat or tickets. The helper refuses to overwrite an existing file.
5. Repeat with BOOKING_CALENDAR_ID set to hello@william-purnell.com for production. Use distinct secrets per environment. When refreshing an existing integration preserve BOOKING_SECRET so existing management links keep working, and coordinate any CRON_SECRET rotation with the scheduler.

## 4 · Environment checklist

| Setting | Purpose |
| --- | --- |
| MONGODB_URI | Private server-side MongoDB connection string |
| MONGODB_DB | Dedicated database name for this environment |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN | Offline access for the selected owner |
| BOOKING_SECRET | Independent random signing key, at least 32 characters |
| CRON_SECRET | Independent random scheduler bearer token, at least 32 characters |
| BOOKING_CALENDAR_ID | Required for preview. Production defaults to hello@william-purnell.com |
| BOOKING_SITE_URL | Required preview HTTPS origin, no trailing slash. Production defaults to https://www.william-purnell.com |
| MAILGUN_API_KEY | Existing EU Mailgun account, authorised sender and verified domain |
| NEXT_PUBLIC_SITE_KEY, RECAPTCHA_SECRET_KEY | Matching reCAPTCHA v2 keys. Allow the exact domain with Google. Host verification accepts the production domains or VERCEL_URL |
| NEXT_PUBLIC_NATIVE_BOOKING | Set to true only for the environment being activated. Rebuild to change modes |

Keep private keys server-side. Verify the preview hostname and BOOKING_SITE_URL match the actual deployment used by the tester. Use a preview calendar owned by the authorised test user, not the production owner. Use controlled guest addresses and sandbox delivery. Keep the booking management page accessible to the test recipient. Review the edge IP forwarding policy and enforce rate limits for POST /api/booking on the trusted edge. Never allow untrusted forwarded headers through a custom proxy.

## 5 · Schedule the worker

A worker must call GET /api/booking/cron every five minutes, including outside business hours, with the HTTP header `Authorization: Bearer <CRON_SECRET>`. Never put this secret in a URL. Missing or wrong secrets return 401. A healthy run returns the number of checked jobs. Individual failures can still require retries. Monitor the last successful invocation and the database checks below.

- **Vercel Pro confirmed** — the following schedule is already in [vercel.json](../../vercel.json). Vercel uses CRON_SECRET. Verify invocation logs after the production deployment. Test preview separately with an authenticated scheduler.
- **Vercel Hobby** — use an external scheduler capable of secure custom headers and five-minute intervals. Do not add the frequent cron configuration on Hobby. [Vercel scheduling limits](https://vercel.com/docs/cron-jobs/usage-and-pricing).

```json
{
  "crons": [
    { "path": "/api/booking/cron", "schedule": "*/5 * * * *" }
  ]
}
```

The worker processes up to eight due appointments per run. It retries transient failures, stops after 12 unsuccessful claims, and checks Google again before sending reminders. Normal reminders are due 24 hours and one hour before the call, subject to scheduler delay. Missed day reminders are skipped inside the last hour. A provider accepting mail immediately before a process crash can still cause a duplicate on retry. No reminder is guaranteed by a calendar invitation alone.

## 6 · Preview and release

- [ ] Enable native booking in preview only. Rebuild. Check /book/general, /book/audit and /book/detail, available dates, timezone changes, form fields and rejection of unverified submissions. Verify no private calendar data in browser responses.
- [ ] Reserve a test time from two browsers. Only one new event should be created. Confirm both calendars, Google Meet, the confirmation email, and the absence of a duplicate invitation on retry. Verify consented booking_confirmed appears once in GA4 DebugView with service only. Pending responses and declines do not report confirmations.
- [ ] Use the private email link to move a call. Check that the old link is invalid and the old slot reappears if still eligible. Use the most recent email to cancel. Reopen the email link after a refresh because the fragment is cleared for privacy.
- [ ] Leave a controlled appointment in place for both scheduled reminders. Check that moved or cancelled times produce none. Check reminders through Mailgun delivery logs and confirm the worker is actually running. Confirm the calendar is free of leftover test bookings.
- [ ] Provision production separately. Enable the worker and verify credentials. Rebuild with the flag enabled, verify a controlled smoke booking, record date and deployment ID in the tracker, then retire public Calendly links as appropriate. Existing Calendly bookings stay managed in Calendly.
- [ ] Roll back by rebuilding with NEXT_PUBLIC_NATIVE_BOOKING=false. Keep the current database, OAuth credentials, management route and reminder worker available for outstanding calls. Confirm the fallback calendar is still valid or use enquiry forms.

## 7 · Monitoring and recovery

Use this read-only check with the private database console. Keep guest details out of logs and the tracker.

In mongosh, select the configured booking database first.

```javascript
const overdue = new Date(Date.now() - 15 * 60 * 1000);

db.discovery_calls.find(
  {
    $or: [
      { state: 'review' },
      { attempts: { $gte: 12 } },
      { due_at: { $lt: overdue } },
      { state: { $in: ['creating', 'moving', 'cancelling'] }, updated_at: { $lt: overdue } },
    ],
  },
  { state: 1, starts_at: 1, previous_start: 1, attempts: 1, due_at: 1, lease_until: 1, updated_at: 1 },
);
```

If pending, inspect the event with the matching Google ID and check worker, database and Mailgun health. Each booking ID is reused on retries. Keep both slots blocked until uncertain changes are reconciled. After resolving a transient fault, an operator can reset attempts to zero and due_at to now for the one affected pending record when its lease is clear. Check delivery logs before replaying mail. For review records, verify attendee, Meet URL, start, status and revision manually. Do not retry or release an uncertain slot blindly. Calendar writes outside this application cannot be locked atomically. Escalate persistent faults to William and contact affected guests from the business inbox.

## Local checks for future changes

Use npm test, npm run lint and npm audit --omit=dev. In PowerShell set NEXT_PUBLIC_NATIVE_BOOKING in the current shell before both build and Playwright. Run npm run build and node_modules/.bin/playwright.cmd test --reporter=list in each mode. The mode-specific tests intercept external booking calls and verification scripts. The isolated replica-set tests use mongodb-memory-server-core, which downloads and caches the MongoDB server binary on first use. A compatible local binary can be selected with MONGOMS_SYSTEM_BINARY. Never point automated tests at real mail or calendar accounts.
