# Phase 6 · Vercel deployment

## Current routing

The website project `wills-freelance-website` builds the repository root from `personalwebsite` on GitHub. Its [rewrite](../../next.config.mjs) forwards `www.william-purnell.com/crm` and the authentication routes to `william-purnell-crm.vercel.app`. On 15 December 2026 the existing CRM project was connected to the same repository on main. Vercel confirmed both Git links, separate roots, CRM Node 24 and the production demo flag. The previous working CLI release was `dpl_72ih7c1W17Aue3djrADmwubh7gsX`.

## One-time Vercel configuration

1. Keep the website project, domain, booking environment and Git settings unchanged. Open the existing **william-purnell-crm** project. Record the current working deployment for rollback.
2. Set Root Directory to `apps/crm`, include files outside the root, use Next.js and Node 24, and leave output directory on automatic. The [CRM configuration](../../apps/crm/vercel.json) installs from the repository lockfile and builds only the CRM. It needs shared modules under packages/crm and lib. The root project's booking cron belongs to the website only.
3. Keep the existing owner binding, Google MFA configuration and database credentials scoped to CRM production. Set `CRM_RESEARCH_DEMO=true` in CRM production. Keep `CRM_WORKSPACE_ENABLED=true`. Leave `CRM_SYNC_ENABLED` off on both projects. Keep receiver test secret, notification credentials and CRM cron unset. No research API key or local environment files are needed for samples. Keep production credentials away from preview branches.
4. Connect this project to the same GitHub repository, production branch `main`. Verify the first deployment builds the intended revision with the CRM configuration. Review changes to shared server modules and deployment configuration before merging. See [Vercel monorepos](https://vercel.com/docs/monorepos) and [build settings](https://vercel.com/docs/builds/configure-a-build).
5. After setup, use the usual push to main. Check the two projects separately. Revert the CRM to the previous known good deployment if its build, owner login, routing or session checks fail.

## Verification

The installed Next.js rewrite can forward the matched hostname as a query parameter. The original one-parameter check returned 404 on this request after successful owner authentication. The regression test covers a single matching hostname and one example, duplicate values and unexpected parameters. Origin and session verification happen independently before sample selection.

- Locally run `npm --prefix apps/crm run build` with dependencies installed from the repository root. Run the tests in [provider setup](06-provider-setup.md). Browser checks render the read-only samples locally. They do not verify the Vercel proxy.
- On the hosted domain, a signed-out visitor must see sign-in. After Google MFA use **Explore fictional discovery calls** in the dashboard. Check all four tabs, private no-store headers, logout and session expiry. Confirm sign-out removes access. No public routes to the samples are required.
- The read-only view uses fixed IDs at `/crm?research=demo-detail` and equivalent tabs. It has no research database reads, edit forms or network calls to providers. Authentication still uses the private auth database. The main dashboard still reads its existing records. Both worker endpoints reject requests in rehearsal mode. Use `npm run dev:research` for the local editable simulation.
- This release does not enable live synchronisation, CRM email delivery, Companies House, production erasure or client portal access. Keep the [recovery and privacy checks](05-privacy.md) open.
