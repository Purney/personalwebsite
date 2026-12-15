import { offers } from '../../../packages/crm/server/research.js';
import { examples } from './examples.js';
import { needLabels, ownerLabels } from '../../../packages/crm/server/research-context.js';

const money = (n, currency = 'GBP') => new Intl.NumberFormat('en-GB', {
  style: 'currency', currency, maximumFractionDigits: 0,
}).format(n);

const time = (n) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'short',
}).format(n);

function escape(value) {
  return String(value ?? 'Unknown').replace(/[\u202a-\u202e\u2066-\u2069]/gu, '�')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function business(company, websiteOnly) {
  if (websiteOnly) {
    return '<h2>Company evidence</h2><p>Website reviewed. Confirm the legal entity on the call. Registry checks are paused.</p><b>Turnover unknown</b>';
  }

  if (!company) {
    return '<h2>Check the company</h2><p>More than one firm could share this name. Confirm its company number or domain before using financial information.</p><b>Turnover unknown</b>';
  }

  const filing = company.filing;
  const amount = filing?.turnover == null ? 'Unknown' : money(filing.turnover, filing.currency);

  return `<h2>Company evidence</h2>
    <p>${escape(company.name)} · ${escape(company.number)}<br>${escape(company.domain)}</p>
    <small>${escape(company.source)} · ${escape(company.checked)}</small>
    <p><b>Turnover · ${amount}</b><br>${filing ? escape(filing.from) + ' to ' + escape(filing.to) : 'No usable accounts'}</p>
    ${filing ? '<small>' + escape(filing.source) + ' · ' + escape(filing.checked) + '</small>' : ''}
    <p>Confirm who can authorise spending separately.</p>`;
}

function evidenceList(brief) {
  if (!brief.references?.length) {
    return '<p>No verified company or attendee sources.</p>';
  }

  const sources = brief.references.map((item) =>
    '<li><b>' + escape(item.label) + '</b><br><small>' + escape(item.url) + ' · ' + escape(item.checked) + '</small></li>');

  return '<details><summary>Review fictional sources</summary><ol>' + sources.join('') + '</ol></details>';
}

function impact(capacity) {
  if (!capacity) {
    return '<h2>Potential value</h2><p>Unknown until the team confirms workload, staff costs and time saved.</p>';
  }

  const { people, times, minutes, rate, reduction, hours, value } = capacity;

  if (capacity.assumption) {
    const amount = value === null ? '' : ' · ' + money(value);
    const cost = rate === null ? 'Hourly cost unknown.' : 'At £' + rate + ' per hour.';

    return `<h2>Potential annual capacity</h2>
      <strong>${hours.toLocaleString('en-GB', { maximumFractionDigits: 1 })} hours${amount}</strong>
      <p>${escape(capacity.assumption)} × 46 working weeks.</p>
      <small>Guest target · ${cost} Check these assumptions before quoting.</small>`;
  }

  return `<h2>Potential annual capacity</h2>
    <strong>${hours.toLocaleString('en-GB', { maximumFractionDigits: 1 })} hours · ${money(value)}</strong>
    <p>${people} people × ${times} tasks per person per month × ${minutes} minutes × 12 months.</p>
    <small>Assumes ${reduction}% of that time could be recovered at ${money(rate)} per hour. This estimates capacity, not cash savings.</small>`;
}

function reviewPanel({ guest, owner, differences }) {
  const conflicts = differences.map((key) => {
    const label = key === 'need' ? 'Primary need' : ownerLabels[key];
    const original = key === 'need' ? needLabels[guest.facts.need] : guest.facts[key];

    return '<li>' + label + ' · ' + escape(original) + '</li>';
  }).join('');
  const options = Object.entries(needLabels).map(([key, label]) =>
    `<option value="${key}" ${owner.need === key ? 'selected' : ''}>${label}</option>`).join('');
  const inputs = Object.entries(ownerLabels).map(([key, label]) =>
    `<label>${label}<textarea form="review" rows="${key === 'notes' ? 4 : 2}" name="${key}" maxlength="500">${escape(owner[key] ?? '')}</textarea></label>`).join('');
  const evidence = guest.evidence.map(([label, value]) =>
    `<dt>${escape(label)}</dt><dd>${escape(value)}</dd>`).join('');

  return `<section><h2>Your research</h2>
    ${conflicts ? '<b>Check these differences on the call</b><p>Before your corrections, the questionnaire suggested</p><ul>' + conflicts + '</ul>' : ''}
    <p>${escape(owner.notes || 'No private notes yet.')}</p>
    <details><summary>Edit research and corrections</summary>
    <p>Use fictional details only. Your entries take priority. Clear a field to use the guest’s answer again. Saving starts a new brief for review.</p>
    <label>Primary need<select form="review" name="need">
    <option value="">Use questionnaire</option>${options}</select></label>
    ${inputs}<button class="primary" form="review" name="action" value="review">Save research</button></details>
    </section><section><details><summary>Original questionnaire choices</summary>
    ${evidence ? '<dl class="choices">' + evidence + '</dl>' : '<p>No recognised choices supplied.</p>'}
    </details></section>`;
}

function content(row, readOnly = false) {
  const { brief, override, reminder } = row;

  if (!brief) {
    return '<section><h2>Call cancelled</h2><p>The brief and pending reminder have been withdrawn.</p><button name="action" value="reset">Restart example</button></section>';
  }

  const { recommendation: fit, facts, questions } = brief;
  const labels = { role: 'Role', authority: 'Approval', budget: 'Budget', tools: 'Tools', pain: 'Reported problem' };
  const selected = override?.offer ?? fit.offer;
  const options = Object.entries(offers).map(([key, name]) =>
    `<option value="${key}" ${selected === key ? 'selected' : ''}>${name}</option>`).join('');
  const evidence = fit.evidence.map((key) => labels[key] || 'Company match').join(', ');
  const origin = brief.recording
    ? 'Saved OpenAI result · ' + escape(brief.recording.model) + ' · ' + escape(brief.recording.date)
    : 'Local rules';

  return `<div class="${readOnly ? 'grid brief' : 'columns'}"><div>
    <section class="fit"><small>${override ? 'Your choice' : 'Suggested starting point'}</small>
    <h2>${offers[selected]}</h2>
    ${override ? '<p>' + escape(override.reason) + '</p><b>Original suggestion · ' + offers[fit.offer] + '</b>' : ''}
    <p>${fit.rationale}</p>
    <small>${fit.confidence} confidence · ${evidence || 'No reliable fit evidence'}<br>${origin}</small>
    </section>
    <section><h2>Attendee brief</h2><dl>${Object.entries(labels).map(([key, name]) =>
      '<dt>' + name + '</dt><dd>' + escape(facts[key]) +
      (row.context?.owner[key] ? '<br><small>Owner review</small>' :
        row.context?.guest.facts[key] ? '<br><small>Questionnaire</small>' : '') + '</dd>').join('')}</dl>
    <small>${escape(brief.source)} · ${escape(brief.checked)}</small>
    ${brief.profile ? '<p>Public role · ' + escape(brief.profile.role) + '</p><small>' + escape(brief.profile.source) + ' · ' + escape(brief.profile.checked) + '</small>' : ''}
    </section>
    ${row.context && !readOnly ? reviewPanel(row.context) : ''}
    <section><h2>Ask on the call</h2><ol>${questions.map((q) => '<li>' + escape(q) + '</li>').join('')}</ol></section>
    ${readOnly ? '' : `<section><details><summary>Change recommendation</summary>
    <label>Starting point<select name="offer">${options}</select></label>
    <label>Reason for change<input name="reason" maxlength="240" placeholder="Use fictional details only"></label>
    <button class="primary" name="action" value="override">Save decision</button>
    ${row.decisions.map((d) => '<p>Version ' + d.revision + ' · ' + offers[d.offer] + ' · ' + escape(d.reason) + '</p>').join('')}
    </details></section>`}</div>
    <aside><section>${impact(brief.capacity)}</section><section>${business(brief.company, brief.websiteOnly)}${evidenceList(brief)}</section>
    <section><h2>Owner reminder</h2><p>${reminder?.state === 'draft' ? 'Draft ready · nothing sent' : 'Scheduled in this simulation'}</p>
    <small>${reminder ? time(reminder.due) : 'No reminder'}</small>
    ${reminder?.state === 'pending' ? '<p><button name="action" value="reminder">Preview 24-hour reminder</button></p>' : ''}
    ${reminder?.body ? '<p><b>' + escape(reminder.subject) + '</b></p><p class="reminder">' + escape(reminder.body) + '</p>' : ''}
    </section>${readOnly ? '' : `<section><h2>Try a change</h2><p>Changes affect this example only.</p>
    <div class="actions"><button name="action" value="update">Update answers</button>
    <button name="action" value="move">Move one day later</button>
    <button name="action" value="cancel">Cancel call</button>
    <button name="action" value="reset">Reset</button></div></section>`}</aside></div>`;
}

export function samplePage(row) {
  const nav = examples.map((item) =>
    `<a href="/crm?research=${item.id}" ${item.id === row._id ? 'aria-current="page"' : ''}>${escape(item.lead.attendee)}</a>`).join('');

  return `<a href="/crm">← Owner workspace</a>
    <nav aria-label="Fictional attendees">${nav}</nav>
    <strong>Fictional call · Read only</strong><h1>${escape(row.practice)}</h1>
    <p>${escape(row.attendee)} · ${time(row.start)} UK time</p>
    <p>These examples use saved results. Live sync and email delivery are off.</p>
    ${content(row, true)}`;
}

export function page(row, message = '') {
  const nav = examples.map((item) =>
    `<a href="/${item.id}" ${item.id === row._id ? 'aria-current="page"' : ''}>${escape(item.lead.attendee)}</a>`).join('');

  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>Call brief · Synthetic CRM</title>
    <link rel="stylesheet" href="/style.css"></head><body>
    <header><b>William Purnell</b><span>Synthetic records · Offline preview</span></header>
    <nav aria-label="Example attendees">${nav}</nav>
    <main><small>Discovery call · Version ${row.revision}</small><h1>${escape(row.practice)}</h1>
    <p class="intro">${escape(row.attendee)} · ${time(row.start)} UK time</p>
    ${message ? '<p role="alert">' + escape(message) + '</p>' : ''}
    <form id="review" method="post" action="/${row._id}"><input type="hidden" name="revision" value="${row.revision}"></form>
    <form method="post" action="/${row._id}"><input type="hidden" name="revision" value="${row.revision}">
    ${content(row)}</form></main>
    <footer>Fictional scenario starting 15 December 2026, 10:00 UK time. All changes disappear when the preview stops.</footer></body></html>`;
}
