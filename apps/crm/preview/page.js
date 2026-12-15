import { offers } from '../../../packages/crm/server/research.js';
import { examples } from './examples.js';

const money = (n, currency = 'GBP') => new Intl.NumberFormat('en-GB', {
  style: 'currency', currency, maximumFractionDigits: 0,
}).format(n);

const time = (n) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'short',
}).format(n);

function escape(value) {
  return String(value ?? 'Unknown').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function business(company) {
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

function impact(capacity) {
  if (!capacity) {
    return '<h2>Potential value</h2><p>Unknown until the team confirms workload, staff costs and time saved.</p>';
  }

  const { people, times, minutes, rate, reduction, hours, value } = capacity;

  return `<h2>Potential annual capacity</h2>
    <strong>${hours.toLocaleString('en-GB', { maximumFractionDigits: 1 })} hours · ${money(value)}</strong>
    <p>${people} people × ${times} tasks per person per month × ${minutes} minutes × 12 months.</p>
    <small>Assumes ${reduction}% of that time could be recovered at ${money(rate)} per hour. This estimates capacity, not cash savings.</small>`;
}

function content(row) {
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

  return `<div class="columns"><div>
    <section class="fit"><small>${override ? 'Your choice' : 'Suggested starting point'}</small>
    <h2>${offers[selected]}</h2>
    ${override ? '<p>' + escape(override.reason) + '</p><b>Original suggestion · ' + offers[fit.offer] + '</b>' : ''}
    <p>${fit.rationale}</p>
    <small>${fit.confidence} confidence · ${evidence || 'No reliable fit evidence'} · ${fit.accepted ? 'Simulated draft' : 'Local rules'}</small>
    </section>
    <section><h2>Attendee brief</h2><dl>${Object.entries(labels).map(([key, name]) =>
      '<dt>' + name + '</dt><dd>' + escape(facts[key]) + '</dd>').join('')}</dl>
    <small>${escape(brief.source)} · ${escape(brief.checked)}</small></section>
    <section><h2>Ask on the call</h2><ol>${questions.map((q) => '<li>' + escape(q) + '</li>').join('')}</ol></section>
    <section><details><summary>Change recommendation</summary>
    <label>Starting point<select name="offer">${options}</select></label>
    <label>Reason for change<input name="reason" maxlength="240" placeholder="Use fictional details only"></label>
    <button class="primary" name="action" value="override">Save decision</button>
    ${row.decisions.map((d) => '<p>Version ' + d.revision + ' · ' + offers[d.offer] + ' · ' + escape(d.reason) + '</p>').join('')}
    </details></section></div>
    <aside><section>${impact(brief.capacity)}</section><section>${business(brief.company)}</section>
    <section><h2>Owner reminder</h2><p>${reminder?.state === 'draft' ? 'Draft ready · nothing sent' : 'Scheduled in this simulation'}</p>
    <small>${reminder ? time(reminder.due) : 'No reminder'}</small>
    ${reminder?.body ? '<p><b>' + escape(reminder.subject) + '</b></p><p>' + escape(reminder.body) + '</p>' : ''}
    </section><section><h2>Try a change</h2><p>Changes affect this example only.</p>
    <div class="actions"><button name="action" value="update">Update answers</button>
    <button name="action" value="move">Move one day later</button>
    <button name="action" value="cancel">Cancel call</button>
    <button name="action" value="reset">Reset</button></div></section></aside></div>`;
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
    <form method="post" action="/${row._id}"><input type="hidden" name="revision" value="${row.revision}">
    ${content(row)}</form></main>
    <footer>Fictional scenario starting 15 December 2026, 10:00 UK time. All changes disappear when the preview stops.</footer></body></html>`;
}
