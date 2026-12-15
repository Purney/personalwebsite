# 10 · Client onboarding

Activate the portal built in 5C after 9D settlement.

## Codex implementation sequence

- [ ] 10A Will issues a recipient-bound single-use invite. Verify deposit again on redemption. Clients cannot invite colleagues.
- [ ] 10B Create a restricted Workspace folder per client in packages/crm/server/files.js. Check inherited permissions, store opaque file references and broker downloads with fresh authorisation.
- [ ] 10C Build apps/portal/app/onboarding checklists per service. For drawing search collect issue sheets, registers, sample drawings, title blocks, path patterns, revisions, permissions and search terms.
- [ ] 10D Track requested, received, rejected and approved inputs with owners and reminders. Review files before use.
- [ ] 10E Record acceptance tests and readiness date once scope, records and access are confirmed. Start the six-week technical search schedule from readiness.

## Will · manual actions

Approve invitations, verify folder access and sign off readiness.

## Acceptance and verification

Try an expired invite, unpaid agreement and unrelated folder. All fail closed. Missing issue sheets leave readiness pending unless explicitly waived with a reason.

Apply the [security checks](security.md) and record results in the [tracker](README.md).
