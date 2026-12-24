import { reveal } from '../../../packages/crm/server/private-fields.js';
import { boundedText } from '../../../packages/crm/server/recording-review.js';
import { actionBar, paymentEvidence } from './pipeline.js';
import { liveBrief, researchDetails, saveResearch, validSource } from '../../../packages/crm/server/live-research.js';
import { needLabels, ownerLabels } from '../../../packages/crm/server/research-context.js';
import { auditPackages } from '../../../packages/crm/server/offers.js';
import { offers } from '../../../packages/crm/server/research.js';
import { escape, impact, money, pricing, time } from './guidance.js';
import { ownerPage } from './dashboard.js';
import { discoveryPanel } from './recordings.js';
import { newProjectForm } from './quote.js';
import { salesAction, salesView } from '../../../packages/crm/server/live-sales.js';

const styles = `
.brief label{display:block;margin:1rem 0;color:#becbe0}
.brief input,.brief textarea,.brief select{display:block;box-sizing:border-box;width:100%;padding:.7rem;margin-top:.25rem;
background:#080f1f;border:1px solid #63799b;color:#fff;font:inherit;border-radius:.4rem;color-scheme:dark}
.brief button{background:var(--accent);color:#080f1f;font-weight:700;border:none;padding:.7rem 1rem}
.brief button:hover{background:white;color:#080f1f}
.brief fieldset{border:0;margin:0;padding:0;min-width:0}
.brief legend{font-weight:bold}
.brief summary{font-weight:600}
.brief .facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr));gap:0 1rem}
.brief li{overflow-wrap:anywhere}
.brief p{white-space:pre-line}
#pipeline .actions{display:flex;gap:.6rem;flex-wrap:wrap}
#pipeline fieldset{margin-top:1rem}
#pipeline legend{margin-bottom:.55rem}
#pipeline .actions button{background:#17253b;color:#edf2f9;border:1px solid #63799b}
#pipeline .actions button:hover{background:#29416a}
#pipeline .actions button[value="optout"],#pipeline .actions button[value="lost"]{color:var(--accent)}
@media(max-width:44rem){.brief aside{grid-row:auto}}
`;

function options(values, selected) {
  return Object.entries(values).map(([value, label]) =>
    `<option value="${escape(value)}"${value === selected ? ' selected' : ''}>${escape(label)}</option>`
  ).join('');
}

function editor(saved) {
  const data = { ...saved.owner, ...saved.sources, ...saved.numbers };
  const audits = Object.fromEntries(auditPackages.map((item) => [item.id, item.name]));

  function field(name, label, type = 'text') {
    const value = name === 'setupLimit' && data.setupLimit != null ? data.setupLimit / 100 : data[name];
    const number = type === 'number' ? ' min="0" step="any"' : '';

    return `<label>${escape(label)}<input name="${name}" type="${type}"${number} maxlength="500" value="${escape(value ?? '')}"></label>`;
  }

  return `<fieldset><legend>Attendee and buying process</legend>
    <label>Primary need<select name="need">${options({ '': 'Use available evidence', ...needLabels }, data.need)}</select></label>
    ${Object.entries(ownerLabels).map(([key, label]) => key === 'notes'
      ? `<label>${label}<textarea name="notes" maxlength="500" rows="4">${escape(data.notes || '')}</textarea></label>`
      : field(key, label)).join('')}
    ${field('setupLimit', 'Confirmed setup limit (£, whole pounds)', 'number')}
    <label>Audit scope<select name="audit">${options({ '': 'Assess scope first', ...audits }, data.audit)}</select></label>
  </fieldset>
  <details><summary>Company and sources</summary>
    <p>Use public HTTPS references without query strings or fragments. Check the legal entity and the attendee yourself. Leave unverified figures blank.</p>
    ${field('company', 'Legal company name') + field('website', 'Company website', 'url') + field('profile', 'Public professional profile', 'url')}
    ${field('turnover', 'Reported annual turnover (£, whole pounds)', 'number') + field('period', 'Financial year ending', 'date')}
    ${field('source', 'Turnover source', 'url') + field('checked', 'Sources checked on', 'date')}
  </details>
  <details><summary>Estimate annual value</summary>
    <p>Enter all five figures to model a monthly workflow. Clear all five to return to the original estimate.</p>
    <div class="facts">${field('people', 'People (1–10,000)', 'number') + field('times', 'Tasks per person per month (up to 10,000)', 'number') +
      field('minutes', 'Minutes per task (up to 1,440)', 'number') + field('rate', 'Hourly cost (£, up to 10,000)', 'number') +
      field('reduction', 'Time saved (0–90%)', 'number')}</div>
  </details>
  <button name="action" value="save">Save research and recalculate</button>`;
}

function salesPanel(row, path) {
  const { lead, tasks, options, version, label, draft } = salesView(row);
  const groups = {
    'Attendance and sales stage': [],
    'Follow-up reminders': [],
    'Correspondence history': [],
    'Close or pause this opportunity': [],
  };

  for (const [key, value] of Object.entries(options)) {
    if (key === 'optout') {
      continue;
    }

    const group = ['remind', 'week', 'snooze', 'complete', 'cancel'].includes(key) ? 'Follow-up reminders'
      : ['follow', 'approve', 'archive', 'discard', 'reply'].includes(key) ? 'Correspondence history'
        : ['lost', 'dormant'].includes(key) ? 'Close or pause this opportunity' : 'Attendance and sales stage';
    groups[group].push(`<button name="sales" value="${key}">${escape(value)}</button>`);
  }

  const buttons = Object.entries(groups).filter(([, items]) => items.length)
    .map(([title, items]) => `<fieldset><legend>${title}</legend><div class="actions">${items.join('')}</div></fieldset>`).join('');
  const timeline = lead.history.slice().reverse().map((item) =>
    `<li>${time(item.at)} · ${escape(item.label)}${item.due ? ' · due ' + time(item.due) : ''}</li>`
  ).join('');
  const approvals = lead.approvals.slice().reverse().map((item) =>
    `<li>${time(item.at)} · ${escape(item.subject)}<p>${escape(item.body)}</p></li>`
  ).join('');
  const reminders = tasks.map((task) =>
    `<li>${escape(task.label)} · ${time(task.due)}${task.state === 'snoozed' ? ' · Snoozed' : ''}</li>`
  ).join('');

  return `<section id="pipeline"><strong>Sales pipeline · William Purnell</strong><h2>${escape(label)}</h2>
    ${reminders ? '<ol>' + reminders + '</ol><small>Reminder actions apply to the first item.</small>' : ''}
    ${draft ? `<h3>${draft.approved ? 'Approved for manual use' : 'Draft for review'}</h3>
      <b>${escape(draft.subject)}</b><p>${escape(draft.body)}</p>
      <small>Copy an approved draft into your email app. The CRM never sends this message.</small>` : ''}
    ${row.review ? '<p>Resolve the identity match before using a draft.</p>' : ''}
    <p>Record a reply here after checking your inbox. Reply tracking is manual.</p>
    <form method="post" action="${path}">
      <input type="hidden" name="salesVersion" value="${version}">${buttons}
    </form>
    ${options.optout ? `<details><summary>Record an opt-out</summary>
      <p>This stops CRM follow-ups across all opportunities using this email address, including future enquiries.</p>
      <form method="post" action="${path}"><input type="hidden" name="salesVersion" value="${version}">
        <button name="sales" value="optout">Confirm opt-out for this address</button></form></details>` : ''}
    <details><summary>Activity and approvals</summary><ol>${timeline}</ol>
    ${approvals ? '<h3>Approval history</h3><ol>' + approvals + '</ol>' : ''}</details></section>`;
}

async function render(row, person, path, report, db) {
  const saved = researchDetails(row);
  const { brief, context, version, suggested, selected, choice } = liveBrief(row);
  const { guest, differences } = context;
  const sources = saved.sources || {};
  const disabled = row.status === 'cancelled' || row.outcome === 'unsuccessful';
  const form = `<form method="post" action="${path}"><input type="hidden" name="version" value="${version}">`;
  const questions = brief.questions.map((question) => `<li>${escape(question)}</li>`).join('');
  const history = (row.researchHistory || []).slice().reverse().map((item) =>
    `<li>${time(item.at)} · ${escape(offers[item.offer])}<p>${escape(reveal(row._id, ['decision', item.version], item.reason))}</p></li>`
  ).join('');
  const turnover = sources.turnover ? money(Number(sources.turnover)) + ' · year ending ' + sources.period : 'Unknown';
  const evidence = guest.evidence.map(([label, value]) => `<dt>${escape(label)}</dt><dd>${escape(value)}</dd>`).join('');
  const conflict = differences.map((key) => ownerLabels[key] || 'Primary need').join(', ');

  return ownerPage(`<strong>${row.parentSource ? 'Project brief' : 'Call brief'}</strong><h1>${escape(person.name)}</h1>
    <p>${escape(person.suppliedCompany || 'Company not supplied')} · ${escape(person.email)}<br>
    ${offers[row.kind]} · ${row.projectName ? escape(row.projectName) : row.start ? time(row.start) + ' UK' : 'Contact enquiry'}</p>
    <a href="/crm?clients=${escape(row.contactId)}">Contact and projects</a>
    ${row.questions ? `<p>${row.quiet ? 'Private booking · No guest emails' : 'Guest invitation and reminders enabled'} ·
      ${row.prepared ? 'Answers received' : row.questions === 'skip' ? 'Questions skipped' :
        row.questions === 'client' ? 'Guest questionnaire' : 'Owner questionnaire'}</p>` : ''}
    ${!disabled && row.questions === 'owner' && !row.prepared && row.start > Date.now() ?
      `<form method="post" action="/crm?clients=questions-${escape(row._id.slice(8))}"><button>Enter pre-qualification answers</button></form>` : ''}
    ${row.note ? '<p class="reminder">Private notes · ' + escape(reveal(row._id, ['manual'], row.note)) + '</p>' : ''}
    ${row.review ? '<mark>Check the company and attendee match before using these notes.</mark>' : ''}
    ${disabled ? '<p>Closed opportunity · Read only</p>' : ''}
    ${actionBar(row, report)}
    <nav class="jump" aria-label="Call brief sections">
      <a href="#pipeline">Sales and follow-ups</a><a href="#research">Research</a>
      <a href="#pricing">Pricing guidance</a>
      ${row._id.startsWith('booking:') ? `<a href="/crm?quote=${escape(row._id)}">Quote and billing</a>` : ''}
    </nav>
    <div class="grid brief"><div>
    ${await newProjectForm(row, db)}
    ${row.parentSource ? '' : discoveryPanel(row)}
    ${row.quote?.approval && row.outcome === 'client' ? `<section><h2>Client project</h2>
      <a href="/crm?project=${escape(row._id)}">Open project →</a></section>` : ''}
    ${row._id.startsWith('booking:') ? `<section><h2>Implementation quote</h2>
      <a href="/crm?quote=${escape(row._id)}">${row.quote ? 'Review quote history' : 'Prepare a quote'} →</a>
      <p>${row.quote?.signature ? 'Review the signed fees and approve each payment request separately.' : 'Prepare a private draft. Signing and sending are manual.'}</p></section>` : ''}
    <section><strong>${choice ? 'Reviewed' : 'Needs review'}</strong><h2>${offers[selected]}</h2>
    <p>${suggested === 'discovery' && !choice ? 'Based on the requested service. Confirm the problem before recommending this offer.' : escape(brief.recommendation.rationale)}</p>
    ${choice ? `<p>Owner decision · ${escape(choice.reason)}</p>` : ''}
    <h3>Questions for the call</h3><ol>${questions}</ol></section>
    ${salesPanel(row, path)}
    ${evidence ? `<section><h2>Questionnaire</h2><dl>${evidence}</dl>
    ${conflict ? `<p>Owner corrections apply to ${escape(conflict)}.</p>` : ''}</section>` : ''}
    <section id="research"><h2>Research</h2><p>Reported turnover · ${escape(turnover)}</p>
    <small>${saved.at ? 'Last update · ' + time(saved.at) : 'No owner research saved'} · Private to you</small>
    ${form}<fieldset${disabled ? ' disabled' : ''}>${editor(saved)}</fieldset></form></section>
    </div><aside id="pricing">${pricing({ brief, context, requested: row.kind }, selected)}<section>${impact(brief.capacity)}</section>
    ${disabled ? '' : `<section><h2>Review the offer</h2>
    <p>Save research changes first. This records your decision without sending a quote.</p>
    ${form}<label>Offer<select name="offer">${options(offers, selected)}</select></label>
    <label>Reason<input name="reason" required maxlength="500"></label>
    <button name="action" value="decide">Save offer decision</button></form></section>`}
    ${history ? `<section><h2>Decision history</h2><ol>${history}</ol></section>` : ''}
    </aside></div>`, styles, 'Call brief');
}

export async function briefRoute(request, id, db, actor) {
  const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' };
  const missing = () => new Response(null, { status: 404, headers });

  if (!validSource(id)) {
    return missing();
  }

  const path = '/crm?brief=' + id;

  if (request.method === 'POST') {
    if (request.headers.get('content-type') !== 'application/x-www-form-urlencoded' ||
        !/^[1-9]\d{0,4}$/.test(request.headers.get('content-length') || '') ||
        Number(request.headers.get('content-length')) > 32000) {
      return new Response(null, { status: 400, headers });
    }

    const body = await boundedText(request.body, 32000).catch(() => null);

    if (body === null) {
      return new Response(null, { status: 400, headers: headers });
    }

    const fields = new URLSearchParams(body);

    if (fields.has('sales')) {
      if (fields.size !== 2 || !await salesAction(db, actor, id, fields.get('salesVersion'), fields.get('sales'))) {
        return new Response('Refresh the call brief and check the current stage.', { status: 409, headers });
      }

      return new Response(null, { status: 303, headers: { ...headers, Location: path + '#pipeline' } });
    }

    if (!await saveResearch(db, actor, id, fields)) {
      return new Response('Unable to save. Check the latest revision, evidence dates and source URLs. Enter all five workload figures or leave all blank.', { status: 409, headers });
    }

    return new Response(null, { status: 303, headers: { ...headers, Location: path } });
  }

  const row = await db.collection('opportunities').findOne({ _id: id });
  const person = row && await db.collection('contacts').findOne({ _id: row.contactId });

  return person ? render(row, person, path, await paymentEvidence(db, [row]), db) : missing();
}
