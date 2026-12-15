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
    <p>${item.prepared ? 'Preparation received. See the private briefing email.' : ''}</p>
    <h3>Activity received</h3><ol>${timeline}</ol></div>
  </details>`;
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
section,aside{min-width:0;overflow-wrap:anywhere}
summary,article{padding:1rem 0;border-top:1px solid #344056}
summary{cursor:pointer}
summary::marker{color:#ffbf00}
.history{background:#101829;padding:.5rem 1rem;border-radius:.4rem}
button{border:1px solid #63799b;background:transparent;color:#e2e8f0;font:inherit;padding:.55rem 1rem;border-radius:.35rem;cursor:pointer;min-height:44px}
article button{margin-top:.6rem}
button:hover,summary:hover{color:#ffcf53}
:focus-visible{outline:3px solid #ffbf00;outline-offset:4px}
mark{background:#ffbf00;color:#050a17;font-size:.8rem;padding:.12rem .4rem;border-radius:.2rem}
@media(max-width:44rem){.grid{grid-template-columns:1fr}aside{grid-row:1}header{gap:.5rem}}
</style></head><body>
<header><strong>William Purnell</strong><form method="post" action="/crm/auth/logout"><button>Sign out</button></form></header>
<main><h1>Owner workspace</h1><p>All times in the UK. Showing up to 50 recent items per list.</p>
<div class="grid"><section><h2>Opportunities</h2>
${rows || '<p>No calls or enquiries have been synced yet.</p>'}</section>
<aside><h2>Inbox · ${data.unread.length}</h2>${notices || '<p>No unread activity.</p>'}
<h2>Notifications</h2>
${data.failed ? '<p>Check email delivery before retrying. Some alerts need review.</p>' : ''}
${data.mailReady ? `<form method="post" action="/crm"><button name="email" value="${data.email ? 'off' : 'on'}">${alerts}</button></form>` : '<p>Email alerts are not connected.</p>'}
</aside></div></main></body></html>`, {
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
