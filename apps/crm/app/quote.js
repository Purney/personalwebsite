import { actionBar, paymentEvidence } from './pipeline.js';
import { descriptions, amounts, quoteContext, saveQuote } from '../../../packages/crm/server/live-quotes.js';
import { validSource } from '../../../packages/crm/server/live-research.js';
import { priceGuide, serviceSplit } from '../../../packages/crm/server/offers.js';
import { offers } from '../../../packages/crm/server/research.js';
import { boundedText } from '../../../packages/crm/server/recording-review.js';
import { ownerPage } from './dashboard.js';
import { escape, time } from './guidance.js';
import { approveBilling, billingView, stages } from '../../../packages/crm/server/live-billing.js';

const styles = `
.quote{max-width:54rem;overflow-wrap:anywhere}
.quote section{background:var(--panel);border:1px solid #344462;border-radius:.7rem;padding:1.25rem;margin:1.25rem 0}
.quote .fees{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:1rem}
.quote label,.quote dt{display:block;color:#c9d8f2;margin:.8rem 0 .3rem}
.quote dd{margin:0;white-space:pre-line}
.quote input:not([type=checkbox]),.quote textarea{width:100%;display:block;font:inherit;background:#050a17;
border:1px solid #7386a9;color:inherit;padding:.7rem;margin-top:.35rem;border-radius:.4rem}
.quote button{margin-top:1rem;background:var(--accent);color:#050a17;font-weight:700;padding:.8rem}
.quote small{display:block;margin-top:1rem}
@media print{body,.quote section{background:white;color:black}header,.quote>form,.quote>a,.quote details,.quote button,.quote .internal,.quote>p{display:none}
.quote dt,.quote strong,.quote small{color:black}.quote dd{break-inside:avoid}}
`;

const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });

function money(pence) {
  return gbp.format(pence / 100);
}

function schedule({ terms: t, hash }, approved = false) {
  const items = { ...t, inputs: t.prerequisites };

  return `<section><strong>${approved ? 'Implementation quotation' : 'Private draft'} · Version ${t.version}</strong>
    <h2>${escape(offers[t.offer])} · ${escape(t.customer)}</h2>
    <p>William Purnell Ltd · Prepared ${time(t.preparedAt)} UK · Valid until ${time(t.expires)} UK</p>
    <div class="fees"><b>${money(t.setup)} build</b><b>${money(t.monthly)} per month</b></div>
    <dl>${Object.entries(descriptions).map(([name, label]) =>
      `<dt>${label}</dt><dd>${escape(items[name])}</dd>`).join('')}</dl>
    <h3>Payment schedule</h3>
    <p>${money(t.deposit)} after signature · ${money(t.balance)} before handover.
    Payment due within ${t.invoiceDays} days of invoicing. ${escape(t.tax)}</p>
    <p>${escape(t.serviceStart)} Build plus 12 months of service totals ${money(t.setup + 12 * t.monthly)}.</p>
    <h3>Service and ownership</h3><p>${escape(t.support)} ${escape(t.overage)}
    Extra work at ${money(t.hourly)} per hour or ${money(t.daily)} per day. One month’s notice to end service.</p>
    <p>${escape(t.ownership)}</p><small>Version fingerprint · ${escape(hash)}</small></section>`;
}

function editor(row, person, { choice, latest, revision }) {
  const detail = choice.offer === 'detail';
  const guide = priceGuide(choice.offer, null, null);
  const previous = latest?.terms.offer === choice.offer ? latest.terms : null;
  const initial = {
    customer: person.suppliedCompany || person.name,
    outcome: detail ? 'Help authorised staff find relevant historic drawings using plain English.' : '',
    scope: detail ? 'Index descriptions and drawing references from agreed issue sheets. Filter by client, project and date. Show the source PDF path and flag unverified locations. Test representative searches and hand over to staff.' : '',
    inputs: detail ? 'Representative issue sheets, agreed archive range, PDF locations, access permissions and an IT contact.' : '',
    exclusions: detail ? 'Drawing image analysis, other libraries and decisions about technical suitability.' : '',
    setup: choice.pricing.fee, monthly: choice.pricing.monthly, hourly: 5000, daily: 35000,
  };
  const values = previous ? { ...previous, inputs: previous.prerequisites } : initial;
  const split = serviceSplit(initial.setup, initial.monthly);
  const notes = row.discovery?.notes;

  return `<form method="post" autocomplete="off">
    <input type="hidden" name="revision" value="${revision}">
    <section><strong>${latest ? 'New revision' : 'New draft'}</strong><h2>${escape(guide.name)}</h2>
    ${notes ? `<details><summary>Private discovery notes · excluded from quote</summary>
      ${Object.values(notes).filter(Boolean).map((note) => `<p>${escape(note)}</p>`).join('')}</details>` : ''}
    <p>Confirm each deliverable, archive limit, licence and dependency. Include only wording suitable for the client.</p>
    ${Object.entries(descriptions).map(([name, label]) => `<label>${label}
      <textarea name="${name}" required rows="${name === 'scope' ? 5 : 2}" maxlength="${name === 'customer' ? 160 : 1200}">${escape(values[name] || '')}</textarea></label>`).join('')}
    </section><section><h2>Fees in GBP</h2>
    <p>Suggested for this client · <b>${money(initial.setup)} setup and ${money(initial.monthly)} monthly</b></p>
    ${split ? `<p>For ongoing support, consider <b>${money(split.setup)} setup and ${money(split.monthly)} monthly</b>.
      Both options total ${money(initial.setup + 12 * initial.monthly)} in year one. The monthly rate continues after that.</p>` : ''}
    <p>Edit both fees before signing. Minimums are ${money(guide.minimum)} setup and ${money(guide.monthly)} monthly.
      Checkout uses the signed monthly fee at handover.</p>
    <div class="fees">${Object.entries(amounts).map(([name, label]) => `<label>${label}
      <input name="${name}" required type="number" step="0.01" min="${({ setup: guide.minimum, monthly: guide.monthly }[name] || 1) / 100}"
      max="9999999.99" value="${(values[name] / 100).toFixed(2)}"></label>`).join('')}</div>
    <p>50% deposit · Balance before handover · No VAT · 14 days to accept and 14 days to pay.</p>
    <label><input type="checkbox" name="reviewed" value="yes" required> I reviewed the discovery requirements and checked this scope and pricing.</label>
    <button name="action" value="revise">${latest ? 'Save new version and reset approval' : 'Save private draft'}</button>
    </section></form>`;
}

function signatureReview(row, latest, revision) {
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

function billingPanel(view, row, person) {
  if (!view) {
    return '';
  }

  const { bindings, rows, next, revision } = view;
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

export async function quoteRoute(request, id, db, actor) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const missing = () => new Response(null, { status: 404, headers });

  if (!actor || !validSource(id) || !id.startsWith('booking:')) {
    return missing();
  }

  if (request.method === 'POST') {
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
      return missing();
    }

    try {
      const form = new URLSearchParams(await boundedText(request.body, 96000));

      if (form.get('action') === 'billing' && form.getAll('action').length === 1) {
        form.delete('action');
        await approveBilling(db, actor, id, form);
      } else {
        await saveQuote(db, actor, id, form);
      }
    } catch {
      return new Response('Reopen the quote and check the latest version, fields and fees. For billing, check Stripe for an existing draft and confirm the customer name and email before retrying.', { status: 409, headers });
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

  return ownerPage(`<div class="quote"><a href="/crm?brief=${id}">← Call brief</a><h1>Implementation quote</h1>
    <p>${escape(person.name)} · ${signature ? 'Billing actions create a Stripe draft or a link for you to review and share. They do not charge the client.' : 'Arrange signing separately. Saving a quote does not send it.'}</p>
    ${signature || (approved && !reason && !stale) ? actionBar(row, await paymentEvidence(db, [row])) : ''}
    ${latest ? schedule(latest, approved && (signature || (!reason && !stale))) : ''}
    ${signature ? `<p>Manual signature recorded · ${escape(signature.name)} · ${escape(signature.signedOn)} · ${escape(signature.reference)}. Version locked.</p>`
      : reason ? `<p>${reason}</p>` : stale ? '<p>Expired or changed. Review and save a new version.</p>'
      : approved ? signatureReview(row, latest, revision)
        : latest ? `<form method="post"><input type="hidden" name="revision" value="${revision}">
          <input type="hidden" name="hash" value="${latest.hash}"><button name="action" value="approve">Approve version ${latest.terms.version} internally</button></form>` : ''}
    <div id="billing">${billingPanel(await billingView(db, row, person), row, person)}</div>
    ${history.map((item) => `<details><summary>Superseded version ${item.terms.version}</summary>${schedule(item)}</details>`).join('')}
    ${reason ? '' : editor(row, person, context)}</div>`, styles, 'Implementation quote and billing');
}
