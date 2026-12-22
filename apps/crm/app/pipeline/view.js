import { actions, inbox, pending, stages } from '../../../../packages/crm/server/tasks.js';
import { simulationOptions } from '../../preview/pipeline.js';

const date = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'short',
});

export function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function status(lead) {
  if (lead.optedOut) {
    return 'Opted out';
  }

  return lead.stage === 'booked' && lead.attendance === 'missed' ? 'Missed call' : stages[lead.stage];
}

function buttons(options) {
  return Object.entries(options).map(([key, name]) =>
    `<button name="action" value="${key}">${escape(name)}</button>`).join('');
}

function controls(lead, board) {
  const all = actions(lead, board.now);
  const reminders = {};
  const decisions = {};
  const progression = {};

  for (const [key, name] of Object.entries(all)) {
    if (['approve', 'discard', 'archive'].includes(key)) {
      decisions[key] = name;
    } else if (['snooze', 'complete', 'cancel', 'follow', 'remind', 'week'].includes(key)) {
      reminders[key] = name;
    } else {
      progression[key] = name;
    }
  }

  const group = (label, opts) => Object.keys(opts).length
    ? `<fieldset><legend>${label}</legend>${buttons(opts)}</fieldset>` : '';

  return `<form method="post" action="/pipeline/${lead.id}">
    <input type="hidden" name="revision" value="${board.revision}">
    ${group('Draft decision', decisions)}${group('Update opportunity', progression)}
    ${group('Reminders · earliest first', reminders)}
    ${group('Simulate events · time advances for everyone', simulationOptions(lead))}
    </form>`;
}

function draftPanel(lead) {
  if (!lead.draft) {
    return '<p>No draft awaiting approval.</p>';
  }

  const { id, approved, subject, body } = lead.draft;

  return `<article><strong>Draft ${id} · ${approved ? 'Approved · delivery disabled' : 'Awaiting your approval'}</strong>
    <h3>${escape(subject)}</h3><p class="letter">${escape(body)}</p></article>`;
}

export function pipelineView(board, id, local = false, meetings = []) {
  const lead = board.leads.find((entry) => entry.id === id);

  if (!lead) {
    return null;
  }

  const link = local ? '/pipeline/' : '/crm?pipeline=';
  const brief = local ? '/' : '/crm?research=';
  const alerts = board.leads.flatMap((item) => inbox(item, board.now).map((label) =>
    `<li><a href="${link + item.id}">${escape(item.attendee)}</a> · ${escape(label)}</li>`));

  if (local) {
    for (const item of meetings) {
      alerts.push(`<li><a href="/pipeline/${escape(item.id)}">${escape(item.guest)}</a> · ${escape(item.label)}</li>`);
    }
  }

  const cards = board.leads.map((item) => {
    const count = inbox(item, board.now).length;

    return `<a href="${link + item.id}" ${item.id === id ? 'aria-current="page"' : ''}>
      <b>${escape(item.attendee)}</b><span>${escape(status(item))}${count ? ' · ' + count + ' alerts' : ''}</span></a>`;
  });
  const tasks = pending(lead);
  const next = lead.issue || (lead.draft && !lead.draft.approved ? 'Review draft' : tasks[0]?.label);
  const approvals = lead.approvals.map((item) =>
    `<details><summary>Draft ${item.id} · ${date.format(item.at)}</summary>
      <p>Approved by ${escape(item.owner)} · Never sent</p><b>${escape(item.subject)}</b>
      <p class="letter">${escape(item.body)}</p></details>`);
  const events = lead.history.slice().reverse().map((event) =>
    `<li>${escape(event.label)}<small>${date.format(event.at)}${event.task ? ' · Reminder ' + event.task + ' · due ' + date.format(event.due) : ''}</small></li>`);

  return `<div class="pipeline">
    <a href="${local ? '/' : '/crm'}">← ${local ? 'Research examples' : 'Owner workspace'}</a>
    <h1>Sales pipeline</h1>
    ${local ? '<a href="/pipeline/demo-call-1">Review fictional meetings →</a>' : ''}
    <p>Fictional records · ${local ? 'Local simulation' : 'Read only'} · ${date.format(board.now)} UK time<br>Live sync and email delivery are off.</p>
    <nav aria-label="Opportunities">${cards.join('')}</nav>
    <div class="panels"><div>
    <section><strong>${escape(status(lead))}</strong><h2>${escape(lead.company)}</h2>
    <p>${escape(lead.attendee)} · Owner ${escape(lead.owner)}<br>Call · ${date.format(lead.start)}</p>
    <a href="${brief + lead.id}">Open call brief</a>
    <h3>Next action</h3><p>${escape(next || 'No pending action')}</p>
    ${draftPanel(lead)}${local ? controls(lead, board) : ''}</section>
    <section><h2>Activity history</h2><ol class="timeline">${events.join('')}</ol></section>
    </div><aside>
    <section><h2>Inbox · ${alerts.length}</h2>${alerts.length ? '<ul>' + alerts.join('') + '</ul>' : '<p>All caught up.</p>'}</section>
    <section><h2>Upcoming reviews</h2>
    ${tasks.length ? '<ol>' + tasks.map((item) =>
      `<li>${escape(item.label)}<small>${date.format(item.due)} · ${item.state}</small></li>`).join('') + '</ol>' : '<p>No pending reminders.</p>'}
    </section><section><h2>Correspondence</h2>
    <p>${lead.thread ? 'Verified fictional thread linked.' : 'No linked thread.'} Gmail is disconnected.</p>
    <small>Every draft requires a separate decision. Approval never sends a message in this demo.</small>
    ${approvals.length ? '<h3>Approval history</h3>' + approvals.join('') : ''}</section>
    </aside></div></div>`;
}

export const pipelineStyles = `
.engagement label{display:block;margin:.75rem 0}
.engagement input{box-sizing:border-box;display:block;width:100%;min-height:44px;padding:.65rem;background:#080f1f;color:#edf2f9;border:1px solid #63799b;border-radius:.35rem;font:inherit}
.engagement form{margin:.5rem 0}
.engagement button{white-space:normal;height:auto;max-width:100%;overflow-wrap:anywhere}
.pipeline nav{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.65rem;margin:1.5rem 0}
.pipeline nav a{display:block;padding:1rem;background:var(--panel);border:1px solid #394961;border-radius:.7rem;text-decoration:none;color:#edf2f9}
.pipeline nav span,.pipeline small{display:block;font-size:.9rem;color:#b5c6de;margin-top:.3rem}
.pipeline nav [aria-current]{background:#202333;border-color:var(--accent);color:var(--accent)}
.pipeline a:not(nav a){color:var(--accent);text-underline-offset:.2rem;background:none;border:0;padding:0;text-decoration:underline}
.pipeline .panels{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(0,1fr);gap:1rem}
.pipeline section{background:var(--panel);border:1px solid #293852;padding:clamp(1rem,2vw,1.5rem);border-radius:.75rem;margin-bottom:1rem;overflow-wrap:anywhere}
.pipeline h2{margin:.4rem 0;font-size:1.4rem}
.pipeline strong,.pipeline legend{color:var(--accent);font-size:.9rem;font-weight:700}
.pipeline article{background:#080f1f;border-left:3px solid var(--accent);padding:1rem}
.pipeline .letter{white-space:pre-line}
.pipeline fieldset{border:0;border-top:1px solid #394961;margin:1rem 0 0;padding:.5rem 0 0;min-width:0}
.pipeline legend{padding-right:.8rem}
.pipeline button{margin:.25rem .35rem .25rem 0}
.pipeline button[value=approve],.pipeline button[value=attended]{background:var(--accent);color:#060b17}
.pipeline ol,.pipeline ul{list-style:none;padding:0;margin-bottom:0}
.pipeline li{padding:.7rem 0;border-bottom:1px solid #293852}
.pipeline li:last-child{border:0}
@media(max-width:48rem){.pipeline .panels{display:block}.pipeline nav{grid-template-columns:repeat(2,minmax(0,1fr))}.pipeline nav a{padding:.65rem}}
`;
