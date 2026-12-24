# Phase 16B · Ongoing security checks

## In the release

- The website and CRM require strict TLS and the expected production Atlas host. Production booking connections require the booking database. Each service identifies itself to Atlas.
- Existing scheduled jobs check the effective database grants hourly. The CRM owner dashboard flags excessive, missing or unverified access, stale checks and upcoming credential reviews. Booking warnings go to website function logs. These checks observe application connections only. They cannot identify every third-party connection to Atlas.
- Review each database credential after 90 days, with a warning seven days beforehand. Age starts at first successful observation of the credential, not the original provider creation date. The monitor keeps a keyed fingerprint. A database administrator must perform the handover below. The applications have no permission to issue their own credentials.
- A separate sensitive CRM production key encrypts new manual notes, saved research inputs and decision explanations, reviewed discovery notes, submitted onboarding answers, ticket titles, conversations, resolutions, milestone notes and review notes. The key is independent of payment encryption. Record and field identifiers bind each ciphertext. Ticket binding includes the member where applicable. The public website does not have either key. Do not overwrite these keys during a password rotation. Loss of a key can make records unreadable.
- Contact names and email addresses, operational metadata, quotes, signed terms, amounts, public project details and records in other services are outside this field encryption scope. Read support for older plaintext remains. The production count check found no nonempty values in the checked private note, discovery, ticket and project fields before rollout. No bulk conversion was performed.
- The CRM production build rejects missing or reused encryption keys and temporary migration credentials. Website Mailgun and reCAPTCHA secrets are scoped to production. Use separate non-production credentials for any future preview that needs these services. Rotate the former shared provider credentials separately since old deployments and local copies can retain access.
- GitHub runs the dependency audit on Monday mornings UTC, relevant pushes and pull requests, and manual dispatch. The workflow is read-only and uses a standard hosted runner only for public repositories. Check Actions for failures. No dependency changes are merged automatically. Use the root package lock for both builds.

## Database rotation and privilege reduction

1. Review the access status in the owner dashboard and booking logs. Start with booking, then portal, then owner authentication and records. Review team owners, MFA and unexpected access in the provider dashboards before rotating.
2. Run `node scripts/check-database-access.mjs booking role` to print the narrow role specification. Substitute `portal`, `crm` or `records` for the other services. If custom roles are unavailable within the existing plan limits, stop before enabling any paid feature. Keep unrelated databases and network rules unchanged.
3. Create a parallel restricted Atlas user scoped to the current cluster. Generate a unique password. Store its connection string in a temporary protected environment as ATLAS_CANDIDATE_URI. Never paste credentials in chat, command arguments, logs or source files.
4. Run `node scripts/check-database-access.mjs booking candidate` with the corresponding service name. Only an exact match passes. Rehearse writes with fictional records in a controlled transaction before switching. Keep the current account available during validation.
5. Change only the relevant production variable on the correct project, redeploy the current verified revision and check the corresponding workflow. Confirm old deployments and workers have drained. Switch back to the previous account if needed before revocation.
6. Revoke the old user only after verification. Update approved local settings and remove temporary credentials. Verify the next scheduled check and record the rotation date without any passwords. Review native Atlas access and connection alerts where offered on the current plan.

## Verification

Run the source suite with the owner Chrome test enabled and ignored deployment copies excluded. Use the local MongoDB binary for isolated tests. Check lint, builds, both npm audit modes and the hosted release checks. After release confirm the next scheduler run records the access status. Test live sign-in separately from simulated passkeys. No real invoices, payments, invitations or backup jobs are needed.
