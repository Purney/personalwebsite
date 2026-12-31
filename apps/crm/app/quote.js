import { comparePlans, interactive, planEditor, tierStyles } from './maintenance.js';
import { reveal } from '../../../packages/crm/server/private-fields.js';
import { verifyOwner } from './verify-owner.js';
import { issueBank } from '../../../packages/crm/server/bacs.js';
import { bankPanel, invoicePath } from './reports/bacs.js';
import { actionBar, paymentEvidence } from './pipeline.js';
import { addProject, canAddProject, customSlots, descriptions, amounts, quoteContext, saveTemplate, saveQuote } from '../../../packages/crm/server/live-quotes.js';
import { liveBrief, validSource } from '../../../packages/crm/server/live-research.js';
import { priceGuide, serviceSplit } from '../../../packages/crm/server/offers.js';
import { offers } from '../../../packages/crm/server/research.js';
import { boundedText } from '../../../packages/crm/server/recording-review.js';
import { ownerPage } from './dashboard.js';
import { escape, time } from './guidance.js';
import { approveBilling, billingView, stages } from '../../../packages/crm/server/live-billing.js';

const styles = tierStyles + `
.quote{max-width:54rem;overflow-wrap:anywhere}
.quote section{background:var(--panel);border:1px solid #344462;border-radius:.7rem;padding:1.25rem;margin:1.25rem 0}
.quote .fees{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:1rem}
.quote label,.quote dt{display:block;color:#c9d8f2;margin:.8rem 0 .3rem}
.quote dd{margin:0;white-space:pre-line}
.quote input:not([type=checkbox]),.quote select,.quote textarea{width:100%;display:block;font:inherit;background:#050a17;
border:1px solid #7386a9;color:inherit;padding:.7rem;margin-top:.35rem;border-radius:.4rem}
.quote button{margin-top:1rem;background:var(--accent);color:#050a17;font-weight:700;padding:.8rem}
.quote small{display:block;margin-top:1rem}
.quote .signatory{break-inside:avoid;margin-top:1.5rem;border-top:1px solid currentColor}
.quote .signatory span{display:inline-block;border-bottom:1px solid currentColor;width:min(15rem,65%);height:2rem}
.quote .guide{border-radius:0;border-top:3px solid var(--accent);background:linear-gradient(125deg,#0a2030,#10162b)}
.guide .open{display:inline-block;margin-top:.4rem}
.guide h2{margin:.45rem 0}
.guide b{color:var(--accent)}
.guide .figures{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem;border-block:1px solid var(--line);padding:1rem 0}
.guide .figures span{display:block;font-size:.89rem;color:var(--muted)}
.guide .figures b{font-size:clamp(1.12rem,3vw,1.6rem);letter-spacing:-.03em}
.guide summary{padding:.7rem 0}
.guide .phases{display:flex;list-style:none;padding:0;gap:.4rem;margin:1.3rem 0 .8rem}
.guide .phases li{flex:1;padding-top:.35rem;border-top:2px solid #42516b;font-size:.84rem}
.guide .phases [aria-current]{color:var(--accent);border-color:currentColor;font-weight:650}
@media(min-width:48rem){
  .guide .proposal{display:grid;grid-template-columns:1fr 1fr;gap:2rem}
  .guide .figures{padding-top:0;border-top:none}
  .guide .figures b{font-size:1.4rem}
}
@media print{body,.quote section{background:white;color:black}header,.quote>form,.quote>a,.quote details,.quote button,.quote .internal,.quote>p{display:none}
.quote dt,.quote strong,.quote small{color:black}.quote dd{break-inside:avoid}}
`;

const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });

function money(pence) {
  return gbp.format(pence / 100);
}

function quoteGuide(row, context, stale) {
  const { choice, latest, reason } = context;
  const { selected, brief, context: research, suggested } = liveBrief(row);
  const sameScope = selected === suggested || (suggested === 'discovery' && selected === row.kind);
  const guide = priceGuide(selected, research, sameScope ? brief.capacity : null);
  const path = '/crm?brief=' + row._id;
  const attendance = row.parentSource || row.sales?.attendance === 'attended';
  const closed = row.review || row.salesHold || row.sales?.optedOut || row.status !== 'confirmed' ||
    row.outcome === 'unsuccessful' || row.outcome === 'client' || row.project ||
    ['dormant', 'lost', 'won'].includes(row.sales?.stage);

  if (closed) {
    return `<section class="guide internal"><h2>Quote on hold</h2><p>Check the opportunity status and contact before quoting.</p>
      <a class="open" href="${path}#pipeline">Review opportunity →</a></section>`;
  }

  const reviewed = choice && !reason;
  const upcoming = row.start && Number(row.start) > Date.now();
  const step = !attendance ? row.sales?.attendance === 'missed' ? 'Review follow-up' :
    upcoming ? 'Prepare for call' : 'Check attendance' : reason ? 'Review offer' :
    stale ? 'Revise quote' : latest ? 'Review version ' + latest.terms.version : 'Edit scope and fees';
  const href = !attendance ? path + (upcoming && !row.sales?.attendance ? '#research' : '#pipeline') :
    reason ? path + '#pricing' : latest && !stale ? '#schedule' : '#editor';
  const label = reviewed ? 'Selected offer' : suggested === 'discovery' && !choice ? 'Requested service' : 'Offer to review';
  const why = choice?.reason || (suggested === 'discovery' ? guide?.question : brief.recommendation.rationale);
  const intro = `<strong>${label}</strong><h2>${escape(guide?.name || offers[selected])}</h2>
    ${why ? '<p>' + escape(why) + '</p>' : ''}`;
  const next = `<a class="open" href="${href}">${step} →</a>`;

  if (!guide || selected === 'audit') {
    return `<section class="guide internal">${intro}<p>Audit pricing stays separate. Review the brief before selecting implementation work.</p>${next}</section>`;
  }

  const { annual, year, monthly, minimum, warning } = guide;
  const value = annual === null ? '<p>To estimate return, confirm team size, frequency, minutes per task, hourly cost and potential time saved.</p>'
    : `<p>Estimated annual value of recovered time <b>${money(annual)}</b>.
      At the suggested fees, first-year ROI is <b>${Math.round((annual - year) / year * 100)}%</b>.</p>`;
  const phases = ['Draft', 'Approval', 'Signature', 'Deposit'];
  const stage = latest && !stale ? 1 : 0;

  return `<section class="guide internal"><div class="proposal"><div>${intro}</div><div>
    <div class="figures"><div><span>${annual === null ? 'Minimum' : 'Suggested'} setup</span><b>${money(guide.suggested)}</b></div>
      <div><span>Monthly service</span><b>${money(monthly)}</b></div></div>
    <p>Year one · ${money(year)} including 12 months of service.</p></div></div>
    ${value}${warning && annual !== null ? '<p>' + escape(warning) + '</p>' : ''}
    <details><summary>Price and payment breakdown</summary>
      <p>Target 20% of annual value across setup and 12 months of service. Minimum ${money(minimum)} setup and ${money(monthly)} monthly.</p>
      <p>${money(guide.deposit)} on signature · ${money(guide.balance)} before handover. Monthly billing starts at handover.</p>
      <p>Private estimate only. Recovered time may not translate into cash savings. Edited fees appear in the saved quote.</p>
      <a href="${path}#research">Review workload figures</a></details>
    ${reason ? '<p>' + (!attendance ? 'Confirm attendance after the call, then save your offer decision in the brief to start drafting.' :
      'Save your offer decision in the call brief to unlock drafting.') + '</p>' :
      '<ol class="phases" aria-label="Quote progress">' + phases.map((item, i) =>
        `<li${stage === i ? ' aria-current="step"' : ''}>${item}</li>`).join('') + '</ol>'}
    ${next}</section>`;
}

function schedule({ terms: t, hash }, approved = false) {
  const comparison = t.plans && !t.plan;
  const items = { ...t, inputs: t.prerequisites };

  return `<section><strong>${approved ? 'Implementation quotation' : 'Private draft'} · Version ${t.version}</strong>
    <h2>${escape(t.projectName || offers[t.offer])} · ${escape(t.customer)}</h2>
    <p>${t.supplier ? `<strong>${escape(t.supplier.companyName)}</strong><br>${escape(t.supplier.registration)}
      <br>Registered office at ${escape(t.supplier.registeredOffice)}<br>` : 'William Purnell Ltd · '}Prepared ${time(t.preparedAt)} UK · Valid until ${time(t.expires)} UK</p>
    <div class="fees"><b>${money(t.setup)} build</b><b>${comparison ? 'Choose one maintenance plan' : money(t.monthly) + ' per month'}</b></div>
    <dl>${Object.entries(descriptions).filter(([name]) => !t.plans || name !== 'response').map(([name, label]) =>
      `<dt>${label}</dt><dd>${escape(items[name])}</dd>`).join('')}</dl>
    <h3>Payment schedule</h3>
    ${t.paymentVersion === 2 ? `<p>Deposit ${money(t.deposit)} · Balance ${money(t.balance)}. ${escape(t.tax)}</p>
    <p>${escape(t.payment)}</p>` : `<p>${money(t.deposit)} after signature · ${money(t.balance)} before handover.
    Payment due within ${t.invoiceDays} days of invoicing. ${escape(t.tax)}</p>`}
    <p>${escape(t.serviceStart)} ${t.plans ? '' : 'Build plus 12 months of service totals ' + money(t.setup + 12 * t.monthly) + '.'}</p>
    ${t.plans ? '<h3>' + (comparison ? 'Tell William your choice to receive a final version for signing' : 'Selected maintenance plan') + '</h3>' + comparePlans(t, money) : ''}
    <h3>Service and ownership</h3><p>${escape(t.support)}</p>
    ${(t.extras || t.services)?.length ? '<ul>' + (t.extras || t.services).map((item) =>
      `<li>${escape(item.name)} · ${item.minutes} minutes per billing month</li>`).join('') + '</ul>' :
      !t.plans && t.services ? '<p>No additional services included.</p>' : ''}
    <p>${escape(t.overage)}
    Extra work at ${money(t.hourly)} per hour or ${money(t.daily)} per day.${t.cancellation ? '' : ' One month’s notice to end service.'}</p>
    ${t.cancellation ? `<h3>Ending a project’s monthly service</h3><p>${escape(t.cancellation)}</p>` : ''}
    <p>${escape(t.ownership)}</p>
    ${!comparison && approved && t.supplierSignatory ? `<div class="signatory">
      <h3>Signed on behalf of ${escape(t.supplier.companyName)}</h3>
      <p>Name: ${escape(t.supplierSignatory)}</p>
      <p>Signature: <span></span></p>
      <p>Date: <span></span></p>
    </div>` : ''}
    ${!comparison && approved && t.clientSignatureBlock ? `<div class="signatory">
      <h3>Signed on behalf of ${escape(t.customer)}</h3>
      <p>Full name: <span></span></p>
      <p>Role: <span></span></p>
      <p>Signature: <span></span></p>
      <p>Date: <span></span></p>
    </div>` : ''}
    <small>Version fingerprint · ${escape(hash)}</small></section>`;
}

function templates(db) {
  return db.collection('preferences').find({ _id: /^template:/ }).sort({ name: 1 }).toArray();
}

function templateEditor(item) {
  const fields = item?.fields || {};
  const kind = item?.kind || 'general';
  const guide = priceGuide(kind, null, null);

  return `<form method="post" autocomplete="off">
    <input type="hidden" name="version" value="${item?.version || 0}">
    <label>Template name<input required name="name" maxlength="80" placeholder="Site layout colouring"
      value="${escape(item?.name || '')}"${item ? ' readonly' : ''}></label>
    <label>Base service<select name="kind"><option value="general">Workflow automation</option>
      <option value="detail"${kind === 'detail' ? ' selected' : ''}>Technical Document Search</option></select></label>
    <p>Use reusable wording only. Leave out client names, files and private details. Only the name and deliverables are required.</p>
    ${Object.entries(descriptions).filter(([id]) => id !== 'customer' && id !== 'response').map(([id, label]) =>
      `<label>${label}<textarea name="${id}" maxlength="1200" rows="${id === 'scope' ? 5 : 2}"${id === 'scope' ? ' required' : ''}>${escape(fields[id] || '')}</textarea></label>`).join('')}
    ${planEditor(item ? fields : {})}
    ${monthlyOptions(fields.services ? fields : null)}
    <h3>Default fees in GBP</h3><p>Leave blank to use the CRM pricing guidance for each project.</p>
    <div class="fees">${Object.entries(amounts).filter(([id]) => id !== 'monthly').map(([id, label]) => `<label>${label}
      <input type="number" name="${id}" min="${({ setup: guide.minimum, monthly: guide.monthly }[id] || 1) / 100}"
        max="9999999.99" step="0.01" value="${fields[id] ? (fields[id] / 100).toFixed(2) : ''}"></label>`).join('')}</div>
    <button>${item ? 'Save template changes' : 'Create template'}</button></form>`;
}

export async function templatePage(request, db, actor) {
  if (request.method === 'POST') {
    try {
      if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
        return new Response(null, { status: 415 });
      }

      await saveTemplate(db, actor, new URLSearchParams(await boundedText(request.body, 96000)));
      return new Response(null, { status: 303, headers: {
        Location: '/crm?report=templates', 'Cache-Control': 'private, no-store',
      } });
    } catch {
      return ownerPage('<h1>Could not confirm the template</h1><p>Check for an existing name, a newer version or invalid fees and service allowances.</p><a href="/crm?report=templates">Review templates</a>', styles, 'Quote templates');
    }
  }

  const items = await templates(db);

  return interactive(ownerPage(`<div class="quote"><h1>Quote templates</h1>
    <p>Choose a template under New project on a <a href="/crm?clients=all">client record</a>. Changes apply to future projects only.</p>
    <section><details id="new"${items.length ? '' : ' open'}><summary>New quote template</summary>${templateEditor()}</details></section>
    ${items.map((item) => `<section><details><summary>${escape(item.name)} · Version ${item.version}</summary>
      ${templateEditor(item)}</details></section>`).join('')}</div>`, styles, 'Quote templates'));
}

export async function newProjectForm(row, db) {
  if (!canAddProject(row) || !row.updatedAt) {
    return '';
  }

  const items = await templates(db);

  return `<details class="internal"><summary>New project for this client</summary>
    <form action="/crm?quote=${row._id}" method="post">
    <p>Start a separate quote with its own billing and access. The project name will be visible to the client.</p>
    <input type="hidden" name="revision" value="${quoteContext(row).revision}">
    <label>Project name<input name="name" required maxlength="100"></label>
    <label>Quote template<select name="kind"><option value="general">Workflow automation</option>
    <option value="detail">Technical Document Search</option>
    ${items.map((item) => '<option value="' + item._id + ':' + item.version + '">' + escape(item.name) + '</option>').join('')}</select></label>
    <p><a href="/crm?report=templates">Manage quote templates</a></p>
    <button name="action" value="new-project">Start separate quote</button></form></details>`;
}

function monthlyOptions(previous) {
  const services = previous?.extras ?? previous?.services ?? [];
  const issue = services.find((item) => item.id === 'issue');
  const include = issue || (previous && !previous.services);

  return `<section><h2>Extras shared by all plans</h2>
    <p>These allowances are in addition to each plan’s limits. Include them in the plan prices.</p>
    <label><input type="checkbox" name="issue" value="yes"${include ? ' checked' : ''}> Include issue-sheet processing</label>
    <label>Minutes per billing month if included
      <input name="issueMinutes" type="number" min="1" max="44640" value="${issue?.minutes ?? 120}"></label>
    <details${services.some((item) => item.id !== 'issue') ? ' open' : ''}><summary>Other monthly services</summary>
    <p>Enter a name and time allowance for each included service. Leave unused rows blank.</p>
    ${customSlots.map((id, index) => {
      const service = services.find((item) => item.id === id);

      return `<div class="fees"><label>Service ${index + 1}
        <input name="${id}" maxlength="80" value="${escape(service?.name || '')}"></label>
        <label>Monthly minutes for service ${index + 1}
        <input type="number" name="${id}Minutes" min="1" max="44640" value="${service?.minutes ?? ''}"></label></div>`;
    }).join('')}</details></section>`;
}

function editor(row, person, { choice, latest, revision }, preference) {
  const method = latest ? latest.terms.method || 'Stripe' : preference;
  const detail = choice.offer === 'detail';
  const guide = priceGuide(choice.offer, null, null);
  const previous = latest?.terms.offer === choice.offer ? latest.terms : null;
  const template = row.quoteTemplate?.kind === choice.offer ? row.quoteTemplate : null;
  const initial = {
    customer: person.suppliedCompany || person.name,
    outcome: detail ? 'Help authorised staff find relevant historic drawings using plain English.' : '',
    scope: detail ? 'Index descriptions and drawing references from agreed issue sheets. Filter by client, project and date. Show the source PDF path and flag unverified locations. Test representative searches and hand over to staff.' : '',
    inputs: detail ? 'Representative issue sheets, agreed archive range, PDF locations, access permissions and an IT contact.' : '',
    exclusions: detail ? 'Drawing image analysis, other libraries and decisions about technical suitability.' : '',
    setup: choice.pricing.fee, monthly: choice.pricing.monthly, hourly: 5000, daily: 35000,
  };
  const values = previous ? { ...previous, inputs: previous.prerequisites } : {
    ...initial, ...(template ? { outcome: '', inputs: '', exclusions: '', ...template.fields } : {}),
  };
  const split = serviceSplit(initial.setup, initial.monthly);
  const notes = reveal(row._id, ['discovery', row.discovery?.recording], row.discovery?.notes);

  return `<form id="editor" method="post" autocomplete="off">
    <input type="hidden" name="revision" value="${revision}">
    <section><strong>${latest ? 'New revision' : 'New draft'}</strong><h2>${escape(template?.name || guide.name)}</h2>
    ${notes ? `<details><summary>Private discovery notes · excluded from quote</summary>
      ${Object.values(notes).filter(Boolean).map((note) => `<p>${escape(note)}</p>`).join('')}</details>` : ''}
    <p>Confirm each deliverable, archive limit, licence and dependency. Include only wording suitable for the client.</p>
    ${Object.entries(descriptions).filter(([name]) => name !== 'response').map(([name, label]) => `<label>${label}
      <textarea name="${name}" required rows="${name === 'scope' ? 5 : 2}" maxlength="${name === 'customer' ? 160 : 1200}">${escape(values[name] || '')}</textarea></label>`).join('')}
    </section>${planEditor(previous || template?.fields)}${monthlyOptions(previous || template?.fields)}<section><h2>Fees in GBP</h2>
    <p>Suggested for this client · <b>${money(initial.setup)} setup and ${money(initial.monthly)} monthly</b></p>
    ${split ? `<p>For ongoing support, consider <b>${money(split.setup)} setup and ${money(split.monthly)} monthly</b>.
      Both options total ${money(initial.setup + 12 * initial.monthly)} in year one. The monthly rate continues after that.</p>` : ''}
    <p>Edit both fees before signing. Minimums are ${money(guide.minimum)} setup and ${money(guide.monthly)} monthly.
      The monthly service starts at handover.</p>
    <label>Payment method for this agreement<select name="method" required>
      <option value="">Choose a method</option>
      <option value="Stripe"${method === 'Stripe' ? ' selected' : ''}>Stripe invoices and automatic monthly payments</option>
      <option value="BACS"${method === 'BACS' ? ' selected' : ''}>BACS for all invoices, including monthly service</option></select></label>
    <p>Signing locks this choice. Bank transfers require manual confirmation after each payment clears.</p>
    <div class="fees">${Object.entries(amounts).filter(([name]) => name !== 'monthly').map(([name, label]) => `<label>${label}
      <input name="${name}" required type="number" step="0.01" min="${({ setup: guide.minimum, monthly: guide.monthly }[name] || 1) / 100}"
      max="9999999.99" value="${(values[name] / 100).toFixed(2)}"></label>`).join('')}</div>
    <p>50% deposit · Balance before handover · No VAT · 14 days to accept and 14 days to pay.</p>
    <label><input type="checkbox" name="reviewed" value="yes" required> I reviewed the discovery requirements and checked this scope and pricing.</label>
    <button name="action" value="revise">${latest ? 'Save new version and reset approval' : 'Save private draft'}</button>
    </section></form>`;
}

function signatureReview(row, latest, revision) {
  if (latest.terms.plans && !latest.terms.plan) {
    return `<section class="internal" id="agreement"><h2>Record the client’s choice</h2>
      <p>Share the printed comparison. After the client chooses, prepare a final version for approval and signature. The expiry date stays the same.</p>
      <form method="post"><input type="hidden" name="revision" value="${revision}">
      <input type="hidden" name="hash" value="${latest.hash}">
      <label>Client’s chosen plan<select required name="selection"><option value="">Choose a plan</option>
      ${latest.terms.plans.map((plan, i) => `<option value="${i}">${escape(plan.name)} · ${money(plan.fee)}/month</option>`).join('')}
      </select></label><button name="action" value="choose-plan">Prepare final version</button></form></section>`;
  }

  return `<p id="agreement">Approved internally · ${time(row.quote.approval.at)} UK. Print this quote or save it as PDF with browser headers and footers off.</p>
    <form method="post" autocomplete="off">
      <input type="hidden" name="revision" value="${revision}">
      <input type="hidden" name="hash" value="${latest.hash}">
      <h2>Record a manual signature</h2>
      <p>Keep the signed agreement in the private client folder. Enter a reference only, without links or file paths. Record it before expiry and before marking the opportunity won.</p>
      <label>Authorised signer<input name="signer" required maxlength="120"></label>
      <label>Date signed (UK)<input type="date" name="signedOn" required></label>
      <label>Document reference<input name="reference" required maxlength="80" pattern="[A-Za-z0-9][A-Za-z0-9 _.\\-]{0,79}" placeholder="Agreement 001"></label>
      <label><input type="checkbox" required name="verified" value="yes"> I checked the signer’s authority and the signed copy matches version ${latest.terms.version}. This locks the quote.</label>
      <button name="action" value="record-signature">Record signature and lock version</button>
    </form>`;
}

function billingPanel(view, row, person, fresh) {
  if (!view) {
    return '';
  }

  const { bindings, rows, next, revision } = view;

  if (!fresh && (next || view.link)) {
    return verifyOwner('quote=' + row._id, 'open Stripe billing controls');
  }

  const terms = row.quote.terms;
  const monthly = next === 'monthly';
  const checkout = monthly && view.checkoutEnabled && !row.project?.handover;
  const history = bindings.map((entry) => {
    const payments = rows.filter((item) => item.stage === entry.stage);
    return `<article><h3>${stages[entry.stage]} · ${money(entry.amountPence)}</h3>
      <p>Stripe reference <code>${escape(entry.provider)}</code></p>
      ${payments.map((item) => `<p>${time(item.received)} UK · ${escape(item.state)}
        ${item.refunded ? ' · Refunded ' + money(item.refunded) : ''}</p>`).join('') ||
        '<p>Awaiting Stripe evidence. Check the invoice or subscription in Stripe.</p>'}</article>`;
  }).join('');

  return `<section class="internal"><h2>Live Stripe billing</h2>${history}
    <p>Review failed payments, refunds and disputes in Stripe. Client access stays unchanged.</p>
    ${view.link ? `<p>Approved monthly Checkout · ${money(terms.monthly)} per month. Share privately with ${escape(person.email)} only.</p>
      <label>Copy this payment link<input readonly value="${escape(view.link)}"></label>`
      : view.pending ? '<p>Checkout link unavailable. Check the session in Stripe before proceeding.</p>' : ''}
    ${next ? `<form method="post" autocomplete="off">
      <h3>${stages[next]} · ${money(terms[next])}${monthly ? ' per month' : ''}</h3>
      <p>${escape(terms.customer)} · ${escape(person.email)} · Signed version ${terms.version}</p>
      <input type="hidden" name="revision" value="${revision}">
      <input type="hidden" name="stage" value="${next}">
      <label>Stripe customer ID<input required name="customer" pattern="cus_[A-Za-z0-9]+" maxlength="100"></label>
      ${checkout ? '<input type="hidden" name="subscription" value="signed"><p>Software Hosting &amp; Maintenance uses the monthly amount in this signed agreement. The client pays at Checkout and every month afterwards. Share only at handover. No email is sent.</p>'
        : monthly ? '<label>Active Stripe subscription ID<input required name="subscription" pattern="sub_[A-Za-z0-9]+" maxlength="100"></label>'
        : '<p>Payment terms are 14 days. Check and send the draft separately in Stripe. No automatic charge.</p>'}
      <label><input type="checkbox" name="confirm" value="yes" required> I verified the recipient and signed fees.
        ${checkout ? 'I confirm handover is ready, no subscription already exists and I approve this recurring payment link.'
          : monthly ? 'I checked client authorisation and the handover date.' : 'I approve this live draft.'}</label>
      <button name="action" value="billing">${checkout ? 'Approve and prepare Checkout link'
        : monthly ? 'Link existing subscription' : 'Create Stripe draft'}</button>
    </form>` : '<p>No new billing action is available at this stage.</p>'}</section>`;
}

export async function quoteRoute(request, id, db, actor, fresh = false) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const missing = () => new Response(null, { status: 404, headers });

  if (!actor || !validSource(id) || (!id.startsWith('booking:') && request.method !== 'POST')) {
    return missing();
  }

  if (request.method === 'POST') {
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
      return missing();
    }

    try {
      const form = new URLSearchParams(await boundedText(request.body, 96000));

      if (form.get('action') === 'new-project') {
        const project = await addProject(db, actor, id, form);
        return new Response(null, { status: 303, headers: { ...headers, Location: '/crm?quote=' + project } });
      }

      if (!id.startsWith('booking:')) {
        return missing();
      }

      if (['issue-bank', 'billing'].includes(form.get('action')) && !fresh) {
        return ownerPage(verifyOwner('quote=' + id, 'review and resubmit this billing action'), styles, 'Verify billing access');
      }

      if (form.get('action') === 'issue-bank') {
        const invoice = await issueBank(db, actor, id, form);
        return new Response(null, { status: 303, headers: { ...headers, Location: invoicePath + invoice } });
      }

      if (form.get('action') === 'billing' && form.getAll('action').length === 1) {
        form.delete('action');
        await approveBilling(db, actor, id, form);
      } else {
        await saveQuote(db, actor, id, form);
      }
    } catch {
      return new Response('Reopen the quote and check the latest version, fields and fees. Check Payments for an existing invoice and verify customer details before retrying.', { status: 409, headers });
    }

    return new Response(null, { status: 303, headers: { ...headers, Location: '/crm?quote=' + id } });
  }

  const row = await db.collection('opportunities').findOne({ _id: id });
  const person = row && await db.collection('contacts').findOne({ _id: row.contactId });

  if (!person) {
    return missing();
  }

  const context = quoteContext(row);
  const { latest, binding, revision, reason } = context;
  const stale = latest && (latest.terms.binding !== binding || latest.terms.expires <= Date.now());
  const approved = latest && row.quote.approval?.hash === latest.hash;
  const signature = row.quote?.signature;
  const history = row.quote?.versions.slice(0, -1).reverse() || [];

  const preference = !reason && !latest && await db.collection('preferences').findOne({ _id: 'pay-method:' + row.contactId });
  const family = row.parentSource || id;
  const siblings = canAddProject(row) ? await db.collection('opportunities').find({
    manual: { $ne: 'client' },
    contactId: row.contactId, _id: { $ne: id }, $or: [{ _id: family }, { parentSource: family }],
  }, { projection: { projectName: 1, kind: 1, 'quote.signature.hash': 1 } }).sort({ createdAt: -1 }).toArray() : [];

  return interactive(ownerPage(`<div class="quote"><a href="/crm?brief=${id}">← ${row.parentSource ? 'Project' : 'Call'} brief</a><h1>${row.projectName ? escape(row.projectName) : 'Implementation quote'}</h1>
    ${siblings.length ? '<details class="internal"><summary>Other projects for this client</summary><ul>' +
      siblings.map((item) => `<li><a href="/crm?quote=${escape(item._id)}">${escape(item.projectName || offers[item.kind] || 'Original project')}</a>
        · ${item.quote?.signature ? 'Signed' : 'Open quote'}</li>`).join('') + '</ul></details>' : ''}
    ${await newProjectForm(row, db)}
    <p>${escape(person.name)}${person.suppliedCompany ? ' · ' + escape(person.suppliedCompany) : ''}</p>
    ${signature ? '<p>Review and share each payment request separately. Preparing it does not charge the client.</p>' :
      '<p>Private until you share it. Arrange signing separately.</p>'}
    ${signature || (approved && !reason && !stale) ? actionBar(row, await paymentEvidence(db, [row])) : ''}
    ${signature || (approved && !reason && !stale) ? '' : quoteGuide(row, context, stale)}
    ${latest ? '<div id="schedule">' + schedule(latest, approved && (signature || (!reason && !stale))) + '</div>' : ''}
    ${signature ? `<p>Manual signature recorded · ${escape(signature.name)} · ${escape(signature.signedOn)} · ${escape(signature.reference)}. Version locked.</p>`
      : reason ? '' : stale ? '<p>Expired or changed. Review and save a new version.</p>'
      : approved ? signatureReview(row, latest, revision)
        : latest ? `<form method="post"><input type="hidden" name="revision" value="${revision}">
          <input type="hidden" name="hash" value="${latest.hash}"><button name="action" value="approve">Approve version ${latest.terms.version} internally</button></form>` : ''}
    <div id="billing">${signature && latest.terms.method === 'BACS'
      ? await bankPanel(row, db, fresh) : billingPanel(await billingView(db, row, person), row, person, fresh)}</div>
    ${history.map((item) => `<details><summary>Superseded version ${item.terms.version}</summary>${schedule(item)}</details>`).join('')}
    ${reason ? '' : editor(row, person, context, preference?.method)}</div>`, styles, 'Implementation quote and billing'));
}
