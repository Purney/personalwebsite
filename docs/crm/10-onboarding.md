# 10 · Client onboarding

**Owner workflow** — In the call brief for a won client with an approved quote, open Client project. Check the signed version and deposit externally before starting. Review, reject or waive each input, then confirm access and acceptance criteria. The checklist never grants account or Drive access. Portal activation and automatic settlement remain separate work.

## Implementation checkpoint · fictional workspace

Scoped lint and 14 tests passed for the fictional workflow, published portal overview and access gates. Drive folder and download functions require an injected restricted token and trusted file map. No real files or invitations were created. Managed identity, membership provisioning and delivery remain disconnected.

Assign each open input to William or the client and set the next UTC deadline. Review the generated reminder before copying. Deposit display checks the signed version. No automatic mail or invitations.

Activate the portal built in 5C after 9D settlement and identity verification.

## Codex implementation sequence

- [ ] 10A Connect the [local invitation controls](05b-client-access.md) to Stripe settlement, approved email delivery, client work email verification, passkey registration and verified recovery. Recheck payment on redemption. Only Will can invite colleagues.
- [ ] 10B Create a restricted Workspace folder per client in packages/crm/server/files.js. Check inherited permissions, store opaque file references and broker downloads with fresh authorisation.
- [ ] 10C Build apps/portal/app/onboarding checklists per service. For drawing search collect issue sheets, registers, sample drawings, title blocks, path patterns, revisions, permissions and search terms.
- [ ] 10D Track requested, received, rejected and approved inputs with owners and reminders. Review files before use.
- [ ] 10E Record acceptance tests and readiness date once scope, records and access are confirmed. Start the six-week technical search schedule from readiness.

## Will · manual actions

Approve invitations, verify folder access and sign off readiness.

## Acceptance and verification

Try an expired invite, unpaid agreement and unrelated folder. All fail closed. Missing issue sheets leave readiness pending unless explicitly waived with a reason.

Apply the [security checks](security.md) and record results in the [tracker](README.md).
