# Phase 6 · research setup and release checks

## Will · credentials

The offline preview needs no keys. For provider verification, use the ignored file `apps/crm/.env.research.local`. Do not put keys in chat, Git, browser code, public environment variables or the booking project.

- Companies House is paused at Will's request. Leave CRM_COMPANIES_HOUSE_API_KEY empty. No registry access is needed for OpenAI checks, the local preview or reviewed website and profile evidence.
- The updated CRM_OPENAI_API_KEY passed model retrieval and generation on 15 December 2026. For rotation use the [OpenAI API keys page](https://platform.openai.com/api-keys). Check project usage separately to confirm credit allocation.
- Review the four [synthetic leads](06-research.md). The recommendations are drafts. Keep owner approval for contact, spend outside the approved research budget and offers.

## Codex · verification

1. Run `npm run research:check` locally. It reports OpenAI key presence without printing values or sending anything. The preview never reads this file.
2. Run `npm run research:check -- --verify` for [model metadata](https://developers.openai.com/api/reference/resources/models/methods/retrieve) only. HTTP 200 confirms only model visibility. No generation, sync or record import occurs. For 401 invalid_api_key replace the key locally, save and retry. Never log the provider's raw error message. Leave the optional --registry flag off while Companies House is paused.
3. Use one shared ledger with majority writes. The synthetic provider check used only monthly counters in crm_records_production.preferences under crm-openai-YYYY-MM, separate from the owner preference. Preserve the current month's balance when isolating the ledger for production workers. Restrict access to find, insert and update on the ledger. Never point paid traffic at the disposable demo collection. Restore or reconcile the current month before restarting after data loss.
4. Inject the shared collection and keys on the server into researchWorkflow. The registry and ai options each take apiKey. The ai options also require budget. Use a controlled synthetic call to check the deployed model, response shape and project usage before enabling any business data. Do not connect the public booking routes.
5. Before live use, complete [recovery and privacy](05-privacy.md), add owner-only authorisation and audited source review, update deletion and backup coverage, and confirm the exact reminder delivery policy. No invitations, live synchronisation or owner email worker are enabled by these checks.

## Synthetic provider check · 15 December 2026

Metadata returned HTTP 200. Five requests were reserved. A diagnostic script discarded the first two responses while reading an absent error field. Their usage was uncertain, so both USD 0.15 holds remain. Three completed responses used 557 input and 81 output tokens in total. The ledger counts USD 0.300111 including the holds and per-request rounding. This is a conservative estimate. Verify invoices separately.

The [saved choices](../../apps/crm/preview/recordings.js) contain only fixed categories. Drawing search and audit prioritised identity. Automation prioritised workflow. All three matched the expected service at medium confidence. The insufficient-evidence example skipped the API. These checks verify integration and question ordering. Service mapping and confidence are prescribed by the rules, so the exercise does not measure independent sales judgement.

## Sources and confidence

With the registry paused, a reviewed HTTPS website must match the lead domain. A reviewed public professional profile must match the attendee name and employer domain or a shared company number, with no contradictory identifier. Keep legal identity unconfirmed and turnover unknown. Website and profile URLs are references only. Do not fetch arbitrary links or collect private profile data.

If re-enabled later, use the [company profile](https://developer-specs.company-information.service.gov.uk/companies-house-public-data-api/reference/company-profile/company-profile) and [accounts filing history](https://developer-specs.company-information.service.gov.uk/companies-house-public-data-api/reference/filing-history/list). Supply the reviewed legal name, number and observation date.

A registry filing does not supply a verified turnover figure by itself. Record the reviewed document transaction ID, number, dates, currency and amount separately. Suppress unmatched financial claims and ask about conflicting roles. Company size never establishes purchasing authority. The current adapter expects owner-reviewed structured evidence. Website scraping and accounts PDF extraction are outside this release.

## Spending policy

Will approved **USD 20 per UTC calendar month** for CRM research. The [draft adapter](../../packages/crm/server/research-ai.js) uses [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) and [structured output](https://developers.openai.com/api/docs/guides/structured-outputs). Recheck pricing and context length before activation and on any model change.

- Keep one ledger document per month. Approved ceiling 20,000,000 micro-USD. Atomically reserve 150,000 micro-USD before each call. If less remains, use the local brief. A duplicate meeting revision does not trigger another paid request.
- The estimate charges every input token at the higher cache-write rate of USD 0.125 per million and output at USD 0.50 per million, rounded up to whole micro-USD. Limit output to 400 tokens. The reservation covers a full 1.05 million token context at these rates. Ambiguous requests retain their reservation. No automatic retries or tools.
- Only controlled need, evidence and question categories go to the model. No contact details, registry documents, raw answers, emails, meeting links or account identifiers. The local rules reject unsupported offers, invented evidence and arbitrary actions. The provider may prioritise an available discovery question.
- This is an application limit for requests through this adapter. It cannot cover other API use, price changes, tax or currency conversion. Reconcile against provider usage. A local fixture run does not consume credit.

## Verification commands

Run `node node_modules/vitest/vitest.mjs run --exclude ".vercel/**"` to exclude staging copies. Run `npm run dev:research` then `node scripts/research-browser-check.mjs` in another terminal for a desktop and mobile walkthrough. Restart the preview after tests to clear fictional overrides.
