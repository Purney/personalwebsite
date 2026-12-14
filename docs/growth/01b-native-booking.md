# Phase 1B · Native discovery calls

13 December 2026 · [Progress](README.md) · Implementation plan prepared before development

**Implementation update** · Local code and tests are in place. Follow [Activation and operations](01b-activation.md) for preview and production. Keep this document as the design record.

## Outcome and boundaries

Visitors book on the existing general, audit or technical detail route, see times in their timezone and receive a Google invite, Meet link, confirmation, reminder emails and a private way to move or cancel. One calendar, hello@william-purnell.com, owns all three types. Keep the Phase 1 routing, enquiry form and consent-based GA4. No paid Calendly upgrade or new public profile. Do not send real invites, change accounts or deploy as part of local development.

Follow the [confirmed operating rules](01b-activation.md#1--will--confirm-operating-rules). Offer weekday half-hour starts from 09:00 through 18:30 immediately with no extra buffer. At midnight London time on 1 January 2027, only the 28-day window shortens to seven days. Keep 24 hours’ minimum notice and four website calls per London day across all services. Remind at 24 hours and one hour when those times are still ahead at booking. Preserve the public URLs in Phase 2.

## Codex work and dependencies

1. **Configuration and safety.** Keep native booking behind an explicit activation setting. Without it retain the working detail calendar and relevant enquiry alternatives. With it enabled, configuration or provider failure must never invent slots. Use a separate server-only connection, Google offline credentials, signing key, cron secret, Mailgun and existing CAPTCHA keys. Keep all secrets out of the client and repository. Use the existing HTML and Tailwind patterns.
2. **Persistence.** Use the MongoDB Node driver and create indexes at first connection in lib/scheduling/store.js. Keep contact details, UTC time, timezone, appointment category, Google event identity, revision, delivery state and timestamps. Use a database transaction and shared calendar lock for reservations, a uniqueness constraint, capacity checks and an idempotent booking identity. Keep both times blocked during an uncertain move. Never hold a transaction open across Google or Mailgun network requests.
3. **Calendar client.** Use Node fetch and Google OAuth refresh, Calendar freeBusy and events APIs. Return only bookable instants. Compute London business hours across daylight saving, localise for the visitor, recheck availability before mutation. Use a stable event ID, Meet conference creation, invitation updates, guarded changes and reconciliation on ambiguous results. Handle missing, cancelled or externally moved events conservatively. Calendar cannot atomically lock out unrelated external writers.
4. **Next route handlers.** Implement no-store availability and booking actions under app/api, with bounded JSON, field allowlists, server-side schedule checks, abuse limits and reCAPTCHA on creation. Issue signed, expiring management capabilities only to the attendee by email. Use a fragment and POST body, no query-string secrets or state-changing GET links. Require an explicit action to cancel. Invalidate previous revisions on a move. Prevent third-party analytics from receiving management credentials.
5. **Delivery and recovery.** Reuse lib/mailgun.js. Persist pending work before remote changes. Attempt immediate calendar sync and send confirmation, then use a bearer-authenticated scheduled endpoint every five minutes for retries and reminders. Protect jobs against concurrent workers. Stop obsolete reminders on move or cancellation. Record completed sends and skip stale reminders. Document the small crash window between provider acceptance and recording delivery. Provide a retention policy and recovery instructions.
6. **Experience.** Build a responsive date and time picker, service-specific qualification, clear required fields, selected time review, verification, confirmation, accessible errors, retry and enquiry fallback. Reuse appointments and bookingPath. Keep the original event name booking_confirmed, once after a successful new appointment with consent, never on a slot click, move, cancellation or failed request. Update privacy disclosures.
7. **Verify and hand over.** Test timezones, DST, notice, conflicts, daily capacity, input, token tampering, duplicate requests, stale changes, provider failures and reminder timing. Test concurrent reservations on an isolated MongoDB replica set. Exercise the production build in Chromium with intercepted providers, including mobile and the disabled path. Run npm test, lint, build, production audit and git diff --check. Record evidence and limitations in the tracker.

## Will · Setup and acceptance

- Confirm availability rules, timezone, retention, reminder wording and the calendar owner. Decide on a managed MongoDB replica set and five-minute scheduler. Keep preview and production credentials separate.
- Authorise only the target Google account for Calendar free/busy and owned event changes, with Meet enabled. Store offline credentials in the host secret manager. Confirm CAPTCHA domains, Mailgun sender and scheduled job access. See the setup runbook to be provided with implementation.
- Use a controlled guest and isolated calendar in preview. Confirm an existing event blocks the correct times, simultaneous attempts yield one booking, both calendars show the same instant and Meet works. Check confirmation, both reminders, updated invites and cancellation. Verify no obsolete reminders or duplicate GA events. Approve privacy wording before release.
- Enable production after checks. Keep the worker running for outstanding appointments even if new bookings are paused. Review pending operations, mail failures, calendar changes and booking counts weekly. Never delete outstanding appointments to roll back the UI.

## Release gates

Local checks and reviewed diff are required for implementation status. Live status additionally requires a provisioned database, verified OAuth, scheduled worker, real authorised delivery and GA DebugView evidence. If any integration is unavailable retain the safe fallback and log exactly what remains. The previous three-link setup is superseded once native scheduling is enabled.

## Integration references

[Google availability](https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query) · [Event creation](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert) · [Conditional changes](https://developers.google.com/workspace/calendar/api/guides/version-resources) · [Offline authorisation](https://developers.google.com/identity/protocols/oauth2/web-server)
