const service = {
  detail: 'Technical Detail Search',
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

function opportunity(item, activities) {
  const history = activities.filter((event) => event.source === item._id);
  const timeline = history.map((event) => `<li>${label(event)} · ${ukDate.format(event.receivedAt)}</li>`).join('');
  const badge = item.review ? '<mark>Check match</mark>' : '';

  return `<details>
    <summary><b>${contact(item)}</b> ${badge}
      <span>${service[item.kind]} · ${labels[item.status]}</span>
      <span>${item.start ? ukDate.format(item.start) : 'Awaiting follow-up'}</span>
    </summary>
    <div class="history"><p>${escape(item.email)}</p>
    <a href="/crm?brief=${escape(item._id)}">Open research and pricing →</a>
    ${item.briefReminder?.state === 'review' ? '<p>Check reminder delivery before retrying.</p>' : ''}
    <p>${item.prepared ? 'Preparation received. See the private briefing email.' : ''}</p>
    <h3>Activity received</h3><ol>${timeline}</ol></div>
  </details>`;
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

      const title = service[item.kind] + ' · ' + (item.status === 'enquiry' ? 'Enquiry' : 'Call');

      return `<form method="post" action="/crm" aria-label="${escape(person.name)} · ${title}">
        <p>${title} · ${escape(outcome)} · Last activity ${item.activity ? ukDate.format(item.activity) : 'unknown'}</p>
        ${outcome === 'client' ? button('open', 'Correct client status to open') : `
          ${button('contact', 'Record contact now')}
          ${outcome === 'unsuccessful' ? button('open', 'Reopen') : ''}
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

  const leads = groups.flatMap((group) => group.links)
    .sort((a, b) => Number(b.due) - Number(a.due) || (a.next?.due ?? Infinity) - (b.next?.due ?? Infinity));
  const due = leads.filter((lead) => lead.due).length;
  const rows = leads.map((row) => {
    const task = row.next ? escape(row.next.label) + ' · ' + ukDate.format(row.next.due) : 'No scheduled review';

    return `<article><a href="/crm?brief=${escape(row._id)}#pipeline">${escape(row.name)} · ${service[row.kind]}</a>
      <span>${escape(row.stage)} · ${row.due ? '<mark>Review now</mark>' : ''} ${task}</span></article>`;
  }).join('');

  return `<section id="reviews"><h2>Sales pipeline · ${due} due</h2>
    ${rows || '<p>Attendance checks and follow-ups will appear here after your first enquiry or booking.</p>'}</section>`;
}

export function dashboard(data) {
  const notices = data.unread.map((entry) => {
    const item = data.opportunities.find((op) => op._id === entry.source);

    return `<article><b>${label(entry)}</b>
      <span>${item ? contact(item) : 'Earlier activity'}</span>
      <span>${ukDate.format(entry.createdAt)}</span>
      <form action="/crm" method="post">
        <button name="read" value="${escape(entry._id)}">Mark read</button>
      </form></article>`;
  }).join('');
  const rows = data.opportunities.map((item) => opportunity(item, data.activities)).join('');
  const alerts = data.email ? 'Pause email alerts' : 'Enable email alerts';

  return ownerPage(`<h1>Owner workspace</h1><p>All times in the UK. Showing up to 50 recent items per list.</p>
${data.rehearsal ? '' : '<p><a href="/crm?report=overview">Business overview and project reviews →</a></p>'}
${data.rehearsal ? '<p><a href="/crm?meeting=demo-call-1">View a fictional client from discovery to support →</a></p>' : ''}
${data.editable ? '<p><a href="/crm?work=demo-call-1">Open editable fictional workspace →</a></p>' : ''}
${data.rehearsal ? '<p><a href="/crm?pipeline=demo-detail">Open fictional sales pipeline →</a></p><p><a href="/crm?research=demo-detail">Explore fictional discovery calls →</a></p>' : ''}
<div class="grid"><section><h2>Opportunities</h2>
${rows || '<p>No calls or enquiries have been synced yet.</p>'}</section>
<aside><h2>Inbox · ${data.unread.length}</h2>${notices || '<p>No unread activity.</p>'}
<h2>Notifications</h2>
${data.failed || data.reviewFailed ? '<p>Check email delivery before retrying. Some alerts need review.</p>' : ''}
${data.mailReady ? `<form method="post" action="/crm"><button name="email" value="${data.email ? 'off' : 'on'}">${alerts}</button></form>` : '<p>Email alerts are not connected.</p>'}
</aside></div>${reviewList(data.retention)}${retentionPanel(data.retention)}`);
}

export function ownerPage(content, styles = '') {
  return new Response(`<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Owner workspace | William Purnell</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#050a17;color:#edf2f9;font:1rem/1.55 system-ui,sans-serif}
main,header{max-width:74rem;margin:auto;padding:1.5rem 5vw}
header{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #263148}
strong,h3{font-size:.8rem;letter-spacing:.13em;color:#ffbf00;text-transform:uppercase}
h1{font-size:clamp(2rem,5vw,3.6rem);letter-spacing:-.05em;line-height:1.1;margin:1rem 0}
h2{font-size:1.3rem}
p,span,ol{color:#becbe0}
span{display:block;font-size:.92rem}
.grid{display:grid;grid-template-columns:2fr 1fr;gap:clamp(1rem,5vw,4rem)}
a{color:#ffcf53;text-underline-offset:.23em}
nav{display:flex;flex-wrap:wrap;gap:.6rem;margin:1.5rem 0}
nav a{padding:.65rem .9rem;border-radius:.45rem;background:#142139;text-decoration:none}
nav [aria-current]{background:#ffbf00;color:#050a17;font-weight:700}
.brief section{padding:1.1rem;background:#101829;border:1px solid #293852;border-radius:.7rem;margin-bottom:1rem}
.brief h2{margin-top:0}
.brief dt,small{color:#becbe0}
.brief dd{margin:0 0 .8rem}
.brief li{margin-bottom:.7rem}
.reminder{white-space:pre-line}
.brief .pricing{border-top:3px solid #ffbf00}
.brief .pricing h2{margin:.4rem 0 1rem}
.price-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.7rem}
.price-list div{padding:.65rem;background:#080f1f;border-radius:.45rem}
.price-list dt{font-size:.85rem}
.price-list div dd{margin:0;font-size:1.35rem;font-weight:700}
.price-list div:nth-child(even) dd,.caution{color:#ffcf53}
.pricing ul{padding-left:1.2rem}
.brief>div{min-width:0}
section,aside{min-width:0;overflow-wrap:anywhere}
summary,article{padding:1rem 0;border-top:1px solid #344056}
summary{cursor:pointer}
summary::marker{color:#ffbf00}
.history{background:#101829;padding:.5rem 1rem;border-radius:.4rem}
#retention{margin-top:2rem;border-top:1px solid #344056}
#retention form{display:flex;gap:.6rem;flex-wrap:wrap;padding-bottom:1rem}
#retention form p{flex-basis:100%;margin-bottom:.25rem}
button{border:1px solid #63799b;background:transparent;color:#e2e8f0;font:inherit;padding:.55rem 1rem;border-radius:.35rem;cursor:pointer;min-height:44px}
article button{margin-top:.6rem}
button:hover,summary:hover{color:#ffcf53}
:focus-visible{outline:3px solid #ffbf00;outline-offset:4px}
mark{background:#ffbf00;color:#050a17;font-size:.8rem;padding:.12rem .4rem;border-radius:.2rem}
@media(max-width:44rem){.grid{grid-template-columns:1fr}aside{grid-row:1}header{gap:.5rem}}
${styles}
</style></head><body>
<header><strong>William Purnell</strong><form method="post" action="/crm/auth/logout"><button>Sign out</button></form></header>
<main>${content}</main></body></html>`, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'origin',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
