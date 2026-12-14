# Phase 4 · Grow qualified organic traffic

[Progress](README.md) · Weeks 7–12 and monthly thereafter · Depends on reliable tracking and approved demonstrations

Goal — bring buyers to useful pages and measure which searches and campaigns lead to qualified calls.

## Will · Market input and distribution

- Supply aggregate Search Console and GA4 results by landing page, anonymised discovery questions and lost-sale reasons. Identify the buyer and business decision behind each query.
- Review technical claims, prices, examples and authorship. Approve client quotes and illustrations. Publish two useful articles per month, adapting each into one LinkedIn post and one short demonstration.
- Contact relevant BIM consultants, IT providers and industry publications personally. Offer useful examples and joint guides. Record referral source and quality. Check Google Business Profile eligibility against how clients meet you.
- Classify calls by practice fit, problem, decision authority and next step. Keep personal details outside this repository.

## Codex · Delivery sequence

1. Map queries to existing pages in data/servicesData.js and app/services. Inspect overlap across workflow automation, implementation and process automation. Consolidate only with evidence and redirects. Preserve ranking URLs.
2. Create a resources index and article template under app/resources with a named author, meaningful update dates, semantic headings, related services and one relevant booking action. Add canonical, breadcrumbs, social preview, honest schema and sitemap tests. Replace hardcoded sitemap dates with reliable dates or omit them.
3. Prioritise two guides on finding historic details and the cost of drawing retrieval. Next cover a searchable CAD library, SharePoint trade-offs, audit deliverables, confidentiality, UK costs and practical workflows. Use original diagrams and link each page to the appropriate demo or service. Avoid duplicating commercial pages.
4. Test status, rendered text, crawlable links, unique metadata, structured data, sitemap, responsive images and mobile performance. Check indexing after publication. Compare the same 28-day windows by source, page, device and non-brand query.
5. For impressions with low clicks test title and description. For visits with few bookings investigate proof, offer fit and CTA. For many unsuitable calls change qualification copy. Change one material variable at a time and log the date.

## Exit and recurring review

At least two reviewed guides published and internally linked, no broken routes, and a recorded comparison of impressions, clicks, measured sessions, booking starts, confirmations, qualified calls, proposals and wins. Flag low sample sizes. Revisit monthly and keep an ordered backlog with owner and evidence in the tracker.

## 14 December 2026 · Local implementation

The [index](http://localhost:3000/resources) and article template live in `app/resources`. Update descriptions, examples and revision dates in `data/guides.js`. Diagrams and the search log live in `public/resources`. For future guides add a unique slug, a matching entry in the analytics allowlist for attribution and coverage in `e2e/resources.spec.js`. Sitemap dates come from content records.

### Query map

Search Console Web, worldwide, 14 November–11 December 2026. These are recommended destinations by intent. Separate query and page exports cannot identify which URL ranked for each query. All listed queries reported zero clicks.

| Query | Impressions | Position | Destination and decision |
| --- | ---: | ---: | --- |
| sme automation services uk | 39 | 28.41 | `/services/business-process-automation` for teams selecting a process to improve |
| email automation workflows united kingdom | 15 | 17.13 | `/services/crm-email-automation` for email handling and follow-up |
| ai email automation uk | 14 | 59 | Same CRM page. Inspect UK queries by device before testing a title |
| automation implementation | 2 | 25.5 | `/services/automation-implementation` for a defined integration |
| which developers offer ai software solutions for workflow automation? | 1 | 3 | `/services/ai-workflow-automation` for selecting a bespoke workflow developer |
| architecture audit | 1 | 84 | `/services/architecture-ai-automation-audit`. Ambiguous intent. Keep the architecture practice audience explicit |

The CRM page recorded 262 impressions and no clicks. The architecture audit page recorded three clicks from 14 impressions. The drawing search page had one impression. The guides address Will’s chosen buyer problem. Demand for their specific titles remains unverified. Preserve existing URLs. Before consolidating, check whether the same query repeatedly splits between pages with equivalent intent across two comparable periods.

### Will · Morning review

1. [ ] Review [finding a drawing](http://localhost:3000/resources/find-old-technical-drawings). Confirm the byline, fictional example, diagram and issue checks. Follow the demo link and try “roof” then “roof eaves”.
2. [ ] Review [timing searches](http://localhost:3000/resources/cost-of-finding-drawings). Open the blank CSV. Check the £45 hourly assumption and £34,500 illustrative staff capacity figure. No cash saving is promised.
3. [ ] Check both booking links on a phone. Approve the examples before deploying.

### Distribution drafts for Will · Unpublished

**Finding drawings**

“You remember the standing seam roof. Nobody remembers the job number. Try searching drawing register titles for ‘roof’, then narrow the list to ‘eaves’. Which issue was actually sent? Here’s a worked example you can try without uploading a drawing.”

[LinkedIn destination after deployment](https://www.william-purnell.com/resources/find-old-technical-drawings?utm_source=linkedin&utm_medium=organic_social&utm_campaign=drawing-guide) · Show the fictional archive, narrow three results to one, open A-502 and point out Rev C. Ask where the practice checks issue status.

**Timing searches**

“How long does it take to find a drawing you can trust? For one week, record active search time, interruptions and unsuccessful searches separately. Then compare two similar tasks. I’ve put together a blank log and a calculator to help estimate the time at stake.”

[LinkedIn destination after deployment](https://www.william-purnell.com/resources/cost-of-finding-drawings?utm_source=linkedin&utm_medium=organic_social&utm_campaign=drawing-calculator) · Show an anonymous example row and change ten minutes to two in the calculator. Explain why the estimate changes from about 767 to 153 hours per year.

### After release

- Codex checks the production URLs, images, sitemap, internal links and Google-selected canonicals in Search Console. Check indexing, consented GA4 events and reporting dimensions for `entry_page` and `entry_campaign`.
- Will records publication and promotion dates, buyer questions, qualified calls, proposals and wins. Publish approved posts and contact relevant partners personally.
- Compare 28 complete days after release with the preceding 28 days in the tracker. Segment by non-brand query, source, device and landing page. For new pages compare their first and second complete windows. Report counts alongside rates and keep unknown outcomes unmeasured.
- Codex drafts two guides per month based on searches and call notes. Will verifies claims before publication. Month two covers searchable CAD libraries and SharePoint trade-offs. Month three covers audit deliverables and confidentiality. Month four covers UK cost factors and a practical automation workflow, subject to pricing approval.
