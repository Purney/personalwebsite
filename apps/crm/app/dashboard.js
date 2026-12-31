import { nextStep } from './pipeline.js';
import { brand, workspaceStyle } from '../../../packages/crm/server/workspace-style.js';

const service = {
  detail: 'Technical Document Search',
  audit: 'Architecture audit',
  general: 'Automation',
};
const labels = {
  confirmed: 'Call booked',
  cancelled: 'Call cancelled',
  prepared: 'Preparation received',
  enquiry: 'New enquiry',
};
const ukDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'short',
});

function escape(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function label(item) {
  return item.type === 'confirmed' && item.order > 11 ? 'Call rescheduled' : labels[item.type];
}

function contact(item) {
  return [item.name, item.company].filter(Boolean).map(escape).join(' · ');
}

export function quickActions() {
  return `<nav aria-label="Add a record">
    <a href="/crm?clients=prospect">Add prospect</a>
    <a href="/crm?clients=schedule">Schedule call</a>
    <a href="/crm?clients=history">Log previous call</a>
    <a href="/crm?clients=client">Add existing client</a></nav>`;
}

function opportunity(item, activities, report) {
  const step = nextStep(item, report);
  const history = activities.filter((event) => event.source === item._id);
  const timeline = history.map((event) => `<li>${label(event)} · ${ukDate.format(event.receivedAt)}</li>`).join('');
  const badge = item.review ? '<mark>Check match</mark>' : '';

  return `<article class="opportunity">
    <div><b>${contact(item)}</b> ${badge}
      <span>${item.manual === 'client' ? '' : escape(item.projectName || service[item.kind]) + ' · '}${escape(step.label)}</span>
      ${item.start && item.start > new Date() ? '<span>' + ukDate.format(item.start) + '</span>' : ''}</div>
    <a class="open" href="${escape(step.href)}" aria-label="${escape(step.action)} for ${contact(item)}">${escape(step.action)} →</a>
    <details><summary>Contact and activity</summary>
    <div class="history"><a href="/crm?clients=${escape(item.contactId)}">View contact and projects</a>
    ${item.manual === 'client' ? '' : '<a href="/crm?brief=' + escape(item._id) + '">Open brief</a>'}<p>${escape(item.email)}</p>
    ${item.briefReminder?.state === 'review' ? '<p>Check reminder delivery before retrying.</p>' : ''}
    <p>${item.prepared ? 'Preparation received. See the private briefing email.' : ''}</p>
    <h3>Activity received</h3>${timeline ? '<ol>' + timeline + '</ol>' : '<p>No recent updates.</p>'}</div>
  </details></article>`;
}

function retentionPanel(groups) {
  if (!groups) {
    return '';
  }

  if (!groups.length) {
    return '<section id="retention"><h2>Prospect retention</h2><p>No contacts to review. Unsuccessful prospects will be flagged three months after their last activity for manual removal.</p></section>';
  }

  const labels = {
    due: 'Review for removal',
    classify: 'Check outcome',
    match: 'Resolve identity before removal',
    client: 'Paying client · protected',
    scheduled: 'Awaiting review date',
    open: 'Open prospect',
  };
  const due = groups.filter(({ state }) => state === 'due').length;
  const rows = groups.map(({ links, state, expiry }) => {
    const person = links[0];
    const date = ['scheduled', 'due'].includes(state) ? ' · ' + ukDate.format(expiry) : '';
    const controls = links.map((item) => {
      const token = escape([item._id, item.order, item.retentionVersion || 0].join(':'));
      const outcome = item.outcome || 'open';
      const upcoming = item.status === 'confirmed' && item.start > new Date();
      const button = (action, text) => `<button name="retention" value="${token}:${action}">${text}</button>`;

      const title = item.projectName ? escape(item.projectName) + ' · Project' :
        service[item.kind] + ' · ' + (item.status === 'enquiry' ? 'Enquiry' : 'Call');

      return `<form method="post" action="/crm" aria-label="${escape(person.name)} · ${title}">
        <p>${title} · ${escape(outcome)} · Last activity ${item.activity ? ukDate.format(item.activity) : 'unknown'}</p>
        ${outcome === 'client' ? button('open', 'Correct client status to open') : `
          ${button('contact', 'Record contact now')}
          ${outcome === 'unsuccessful' ? button('open', 'Reopen prospect') : ''}
          ${outcome !== 'unsuccessful' && !upcoming ? button('unsuccessful', 'Mark unsuccessful') : ''}
          ${button('client', 'Mark paying client')}`}
      </form>`;
    }).join('');

    return `<details><summary>${escape(person.name)} · ${labels[state]}${date}</summary>
      <div class="history"><p>${escape(person.email)}</p>${controls}</div></details>`;
  }).join('');

  return `<section id="retention"><h2>Prospect retention · ${due} due for review</h2>
    <p>Review unsuccessful prospects three calendar months after their last activity. Record contact only after a real conversation or reply. Check linked records and any payments before manual removal. Nothing is deleted automatically.</p>
    ${rows}</section>`;
}

function reviewList(groups) {
  if (!groups) {
    return '';
  }

  const leads = groups.flatMap((group) => group.links).filter((lead) => lead.due || lead.next)
    .sort((a, b) => Number(b.due) - Number(a.due) || (a.next?.due ?? Infinity) - (b.next?.due ?? Infinity));
  const due = leads.filter((lead) => lead.due).length;
  const rows = leads.map((row) => {
    const task = row.next ? escape(row.next.label) + ' · ' + ukDate.format(row.next.due) : 'No scheduled review';

    return `<article><a href="/crm?brief=${escape(row._id)}#pipeline">${escape(row.name)} · ${service[row.kind]}</a>
      <span>${escape(row.stage)} · ${row.due ? '<mark>Due now</mark>' : ''} ${task}</span></article>`;
  }).join('');

  return `<section id="reviews"><h2>Scheduled reviews · ${due} due</h2>
    <p>Open a name to confirm attendance, review a draft or record a reply.</p>
    ${rows || '<p>Attendance checks and follow-ups will appear here after your first enquiry or booking.</p>'}</section>`;
}

export function dashboard(data) {
  const notices = data.unread.map((entry) => {
    const item = data.opportunities.find((op) => op._id === entry.source);

    return `<article><b>${label(entry)}</b>
      ${item ? `<a href="/crm?brief=${escape(item._id)}">${contact(item)}</a>` : '<span>Earlier activity</span>'}
      <span>${ukDate.format(entry.createdAt)}</span>
      <form action="/crm" method="post">
        <button name="read" value="${escape(entry._id)}" aria-label="Mark read · ${label(entry)} · ${item ? contact(item) : ukDate.format(entry.createdAt)}">Mark read</button>
      </form></article>`;
  }).join('');
  const rows = data.opportunities.map((item) => opportunity(item, data.activities, data.report)).join('');
  const alerts = data.email ? 'Pause email alerts' : 'Enable email alerts';

  const due = data.retention?.flatMap((group) => group.links).filter((lead) => lead.due).length;

  return ownerPage(`<div class="desk"><h1>Owner workspace</h1>
<p>UK time · Up to 50 recent items per list</p>
${data.ownerPasskey === false ? `<section role="status"><h2>Set up your owner passkey</h2>
<p>There’s no owner passkey on file. Register one to finish signing in when Google skips its second step.</p>
${data.canRegister ? '<a href="/crm?security=manage">Create an owner passkey now →</a>' :
  'Sign in again with fresh Google two-step verification to register a passkey.'}</section>` : ''}
${data.databaseWarnings?.length ? `<section role="status"><h2>Database security</h2><ul>
${data.databaseWarnings.map((warning) => '<li>' + escape(warning) + '</li>').join('')}</ul></section>` : ''}
${data.rehearsal ? '' : quickActions()}
<nav class="summary-links" aria-label="Workspace shortcuts">
${data.retention ? `<a href="#reviews"><b>${due}</b>Sales reviews due</a>` : ''}
<a href="#opportunities"><b>${data.opportunities.length}</b>Recent opportunities</a>
<a href="#inbox"><b>${data.unread.length}</b>Unread updates</a>
${data.retention ? '<a href="#retention"><b>↘</b>Review retention</a>' : ''}
</nav>
${data.rehearsal ? '<p><a href="/crm?meeting=demo-call-1">View a fictional client from discovery to support →</a></p>' : ''}
${data.editable ? '<p><a href="/crm?work=demo-call-1">Open editable fictional workspace →</a></p>' : ''}
${data.rehearsal ? '<p><a href="/crm?pipeline=demo-detail">Open fictional sales pipeline →</a></p><p><a href="/crm?research=demo-detail">Explore fictional discovery calls →</a></p>' : ''}
<div class="grid"><div><section id="opportunities"><h2>Client pipeline</h2>
${rows || '<p>No calls or enquiries have been synced yet.</p>'}</section>${reviewList(data.retention)}</div>
<aside><section id="inbox"><h2>Inbox · ${data.unread.length}</h2>${notices ? '<p>Marking an update read removes it from this list. The activity stays on the contact.</p>' + notices : '<p>No unread activity.</p>'}</section>
<section><h2>Owner email alerts</h2>
<p>Changes affect your notifications only. Nothing is sent to prospects.</p>
${data.failed || data.reviewFailed ? '<p>Check email delivery before retrying. Some alerts need review.</p>' : ''}
${data.mailReady ? `<form method="post" action="/crm"><button name="email" value="${data.email ? 'off' : 'on'}">${alerts}</button></form>` : '<p>Email alerts are not connected.</p>'}
</section></aside></div>${retentionPanel(data.retention)}</div>`, '', 'Workspace', !data.rehearsal);
}

export function ownerPage(content, styles = '', title = 'Owner workspace', navigation = true) {
  return new Response(`<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} | William Purnell</title>
<style>
*{box-sizing:border-box}
main,header{max-width:74rem;margin:auto;padding:1.5rem 5vw}
header{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #263148}
strong,h3{font-size:.8rem;letter-spacing:.13em;color:var(--accent);text-transform:uppercase}
h1{font-size:clamp(2rem,5vw,3.6rem);letter-spacing:-.05em;line-height:1.1;margin:1rem 0}
h2{font-size:1.3rem}
p,span,ol{color:#becbe0}
span{display:block;font-size:.92rem}
.grid{display:grid;grid-template-columns:2fr 1fr;gap:clamp(1rem,5vw,4rem)}
a{color:var(--accent);text-underline-offset:.23em}
nav{display:flex;flex-wrap:wrap;gap:.6rem;margin:1.5rem 0}
nav a{padding:.65rem .9rem;border-radius:.45rem;background:#142139;text-decoration:none}
nav [aria-current]{background:var(--accent);color:#050a17;font-weight:700}
.brief section{padding:1.1rem;background:var(--panel);border:1px solid #293852;border-radius:.7rem;margin-bottom:1rem}
.brief h2{margin-top:0}
.brief dt,small{color:#becbe0}
.brief dd{margin:0 0 .8rem}
.brief li{margin-bottom:.7rem}
.reminder{white-space:pre-line}
.brief .pricing{border-top:3px solid var(--accent)}
.brief .pricing h2{margin:.4rem 0 1rem}
.price-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.7rem}
.price-list div{padding:.65rem;background:#080f1f;border-radius:.45rem}
.price-list dt{font-size:.85rem}
.price-list div dd{margin:0;font-size:1.35rem;font-weight:700}
.price-list div:nth-child(even) dd,.caution{color:var(--accent)}
.pricing ul{padding-left:1.2rem}
.brief>div{min-width:0}
section,aside{min-width:0;overflow-wrap:anywhere}
summary,article{padding:1rem 0;border-top:1px solid #344056}
summary{cursor:pointer}
summary::marker{color:var(--accent)}
.history{background:var(--panel);padding:.5rem 1rem;border-radius:.4rem}
#retention{margin-top:2rem;border-top:1px solid #344056}
#retention form{display:flex;gap:.6rem;flex-wrap:wrap;padding-bottom:1rem}
#retention form p{flex-basis:100%;margin-bottom:.25rem}
button{border:1px solid #63799b;background:transparent;color:#e2e8f0;font:inherit;padding:.55rem 1rem;border-radius:.35rem;cursor:pointer;min-height:44px}
article button{margin-top:.6rem}
summary:hover{color:var(--accent)}
mark{background:var(--accent);color:#050a17;font-size:.8rem;padding:.12rem .4rem;border-radius:.2rem}
@media(max-width:44rem){.grid{grid-template-columns:1fr}aside{grid-row:1}header{gap:.5rem}}
${styles}
${workspaceStyle}
main,header{max-width:80rem;padding:1.5rem clamp(1rem,4vw,3rem)}
.appbar{gap:1rem;flex-wrap:wrap}
.appbar>a{text-decoration:none}
.appbar nav{margin:0 auto 0 1rem;gap:.25rem}
.appbar nav a{background:none;color:#c6d4eb;font-size:.95rem;font-weight:600}
.appbar nav a:hover,.appbar nav a[aria-current]{background:#1b2a42;color:var(--accent)}
.appbar form{margin:0}
.appbar button{font-size:.92rem}
.grid{gap:1.25rem;grid-template-columns:minmax(0,1.8fr) minmax(17rem,1fr)}
.grid>div{min-width:0}
.desk h1{margin-bottom:0}
.desk>p{margin-top:.35rem}
.desk section,.report .grid>section,.report aside{background:var(--panel);border:1px solid var(--line);margin:0 0 1.25rem;padding:1.35rem}
.desk h2,.report .grid h2:first-child{margin:0}
.desk h2+p{font-size:.94rem;margin-top:.45rem}
.summary-links{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr));gap:.85rem}
.summary-links a{display:flex;align-items:center;gap:.9rem;color:#d6e1f2;border:1px solid var(--line);background:var(--panel);padding:1rem;font-size:.95rem;border-radius:0;min-width:0;overflow-wrap:anywhere}
.summary-links a b{font-size:1.55rem;color:var(--accent);font-variant-numeric:tabular-nums}
.summary-links a:hover,.jump a:hover{border-color:var(--accent)}
.next-step{border:1px solid var(--line);border-left:4px solid var(--accent);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:1rem;padding:1rem;margin:1rem 0;border-radius:.75rem;background:var(--panel)}
.next-step strong{color:var(--paper)}.next-step .open{display:inline-block}
@media print{.next-step{display:none}}
.opportunity{display:grid;grid-template-columns:1fr auto;align-items:center;gap:.5rem}
.opportunity details{grid-column:1/-1}
.opportunity summary{padding:.5rem 0;border:0;color:#b9c8df;font-size:.93rem}
.open{display:inline-block}
.open:hover{background:white;color:var(--ink)}
main .jump a{border:1px solid var(--line);color:#e1ebfb}
main h3,main strong{font-size:.95rem;letter-spacing:0;text-transform:none}
main :is(input,select,textarea){border-radius:.45rem;min-width:0}
main :is(input,select):not([type=checkbox],[type=hidden]){min-height:44px}
main input[type=checkbox]{width:1.1rem;height:1.1rem;vertical-align:middle}
main button{white-space:normal;overflow-wrap:anywhere}
main :is(.project,.quote,.recording,.brief) button{font-size:.85rem;letter-spacing:.06em;border-radius:0}
main button:hover{border-color:var(--accent)}
main summary{min-height:44px}
main .project,main .quote,main .recording{margin-inline:auto}
main .project form,main .quote form{margin-block:.9rem}
main .project form+form{border-top:1px solid var(--line);padding-top:.75rem}
@media(max-width:54rem){.grid{grid-template-columns:1fr}.grid aside{grid-row:auto}.appbar nav{order:3;width:100%;margin:0}.appbar nav a{padding:.6rem}.appbar{padding-block:1rem}}
@media(max-width:32rem){.opportunity{grid-template-columns:1fr}.open{text-align:center}.summary-links{grid-template-columns:repeat(2,minmax(0,1fr))}.summary-links a{display:block;padding:.8rem}.summary-links b{display:block}.desk section{padding:1rem}.appbar{gap:.5rem}}
@media print{body{background:white;color:black}p,span,ol,main strong,main h3,small{color:black}}
</style></head><body>
<a class="skip" href="#main">Skip to content</a>
<header class="appbar"><a href="/crm" aria-label="William Purnell workspace">${brand}</a>
${navigation ? `<nav aria-label="Owner navigation">
<a href="/crm"${title === 'Workspace' ? ' aria-current="page"' : ''}>Workspace</a>
<a href="/crm?report=overview"${title === 'Business overview' ? ' aria-current="page"' : ''}>Business overview</a>
<a href="/crm?clients=all"${title === 'Client projects' ? ' aria-current="page"' : ''}>Client projects</a>
<a href="/crm?report=payments"${title === 'Payments' ? ' aria-current="page"' : ''}>Payments</a>
<a href="/crm?report=templates"${title === 'Quote templates' ? ' aria-current="page"' : ''}>Quote templates</a>
<a href="/crm?security=manage">Owner passkey</a></nav>` : ''}
<form method="post" action="/crm/auth/logout"><button>Sign out</button></form></header>
<main id="main">${content}</main></body></html>`, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'origin',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
