import { allowance, projectTerms, projectVersion, saveProject } from '../../../packages/crm/server/live-project.js';
import { validSource } from '../../../packages/crm/server/live-research.js';
import { boundedText } from '../../../packages/crm/server/recording-review.js';
import { ownerPage } from './dashboard.js';
import { escape, time } from './guidance.js';

const styles = `
.project{max-width:52rem;overflow-wrap:anywhere}
.project section{background:#101829;border:1px solid #344462;border-radius:.7rem;padding:1.2rem;margin:1.2rem 0}
.project input:not([type=checkbox]),.project select{padding:.6rem;width:100%;background:#050a17;color:inherit;border:1px solid #8395ae;font:inherit}
.project label{display:block;margin:.65rem 0}
.project button{padding:.6rem .85rem;margin:.4rem .3rem .4rem 0;background:#ffbf00;color:#050a17;font-weight:bold}
.project summary{cursor:pointer;padding:.55rem 0}
`;

function onboarding(p, form) {
  if (!p) {
    return `<section><h2>Open an internal project</h2>
      ${form('start', 'Create checklist', '<label><input type="checkbox" required name="confirmed" value="yes"> I checked the signed agreement and deposit externally against this quote version.</label>')}
      <p>This records your check only. No portal, payment status or invitation changes.</p></section>`;
  }

  const list = p.inputs.map(({ title, status, reason, due }, i) => {
    const index = `<input type="hidden" name="index" value="${i}">`;
    const explain = index + '<label>Reason<input name="reason" required maxlength="300"></label>';
    const controls = status === 'received' ? form('approved', 'Approve input', index) + form('rejected', 'Reject', explain)
      : form('received', 'Record receipt', index) + form('waived', 'Waive', explain);

    return `<details><summary>${escape(title)} · ${status}${status === 'requested' && due < Date.now() ? ' · overdue' : ''}</summary>
      <p>Client input · Review by ${time(due)} UK. ${escape(reason || '')}</p>
      ${['approved', 'waived'].includes(status) ? '' : controls}</details>`;
  }).join('');
  const complete = p.inputs.every((item) => ['approved', 'waived'].includes(item.status));

  return `<section><h2>Client inputs</h2><p>Keep files in the restricted Workspace folder. Record status only.</p>${list}
    ${p.ready ? `<p>Ready ${time(p.ready.at)} UK ${p.ready.target ? '· Target ' + time(p.ready.target) : ''}</p>`
      : complete ? form('ready', 'Confirm access, scope and acceptance tests') : ''}</section>`;
}

function input(key, label, type = 'text') {
  return `<label>${label}<input name="${key}" type="${type}" maxlength="300" required></label>`;
}

function select(key, label, options) {
  return `<label>${label}<select name="${key}">${options.map((name) => `<option>${name}</option>`).join('')}</select></label>`;
}

function delivery(p, form) {
  const tasks = (p.tasks || []).map((task, index) => `<li>${task.kind} · ${escape(task.title)}
    ${task.done ? ' · Closed' : form('done', task.blocking ? 'Mark complete' : 'Close request without authorising work',
      `<input type="hidden" name="index" value="${index}">`)}</li>`).join('');
  const demos = (p.milestones || []).map((m) =>
    `<li>v${m.version} · ${escape(m.label)} · ${escape(m.demo)} · ${escape(m.notes)}</li>`).join('');
  const costs = (p.costs || []).map((c) => `<li>${c.date} · ${escape(c.ref)} · ${c.kind} · £${(c.amount / 100).toFixed(2)}</li>`).join('');

  return `<section><h2>Delivery</h2><ul>${tasks}</ul><p>Quote changes separately. Closing a request does not approve new work.</p>
    ${p.finalAccepted ? '' : form('task', 'Add task', select('kind', 'Classification', ['Build', 'Defect', 'Change request']) + input('title', 'Task'))}
    <h3>Reviewed demos</h3><ol>${demos}</ol>
    ${p.finalAccepted ? '' : form('demo', 'Record demo', input('title', 'Milestone') + input('build', 'Build reference') + input('decision', 'Reviewed decision'))}
    <h3>Deployment</h3><p>${escape(p.deployment?.version || 'No build recorded')} · ${escape(p.deployment?.health || 'Unchecked')} · Rollback ${escape(p.deployment?.rollback || 'Unavailable')}</p>
    ${form('release', 'Record build status', input('build', 'Release label only') + select('health', 'Health', ['healthy', 'down']))}</section>
    <section><h2>Delivery costs</h2><p>Internal labour · £50 per hour or £350 per day. Quote rates are separate.</p><ul>${costs}</ul>
    ${form('cost', 'Log cost', input('ref', 'Unique work reference') + input('date', 'Date', 'date') +
      select('kind', 'Basis', ['hours', 'day', 'hosting', 'provider', 'fees', 'processing']) + input('value', 'Hours, 1 for a day, or GBP for expenses'))}</section>`;
}

function handover(p, form) {
  const demo = p.milestones?.at(-1);
  let body = '<p>Complete blockers and record a healthy build matching the latest demo reference.</p>';

  if (p.handover) {
    body = `<p>Handed over ${time(p.handover.at)} UK · ${escape(p.handover.training)} · ${escape(p.handover.support)}</p>
      <p>Monthly service · £${(p.terms.monthly / 100).toFixed(2)} · External collection</p>
      ${p.review ? `<p>Reviewed · ${escape(p.review.notes)}</p>` : `<p>Review due ${time(p.reviewDue)} UK</p>${form('review', 'Record review', input('notes', 'Review outcome'))}`}`;
  } else if (p.finalAccepted) {
    body = `<p>Final acceptance recorded. Confirm the £${(p.terms.balance / 100).toFixed(2)} balance externally before handover.</p>
      ${form('handover', 'Record handover now', input('training', 'Setup and training completed') +
        input('support', 'Support contact role') + input('evidence', 'External verification reference only') +
        '<label><input type="checkbox" name="confirmed" value="yes" required> I verified full payment, client authorisation and monthly service activation externally. This entry does not charge the client.</label>')}`;
  } else if (demo && demo.demo === p.deployment?.version && p.deployment.health === 'healthy' &&
      !p.tasks?.some((task) => task.blocking && !task.done)) {
    body = form('final', 'Record external final acceptance', `<input type="hidden" name="hash" value="${demo.hash}">` +
      input('evidence', 'Client acceptance reference for demo v' + demo.version));
  }

  return `<section><h2>Handover</h2>${body}</section>`;
}

function support(p, form) {
  const now = Date.now();
  const active = !p.end || now < p.end;
  const tags = ['Question', 'Defect', 'Hosting', 'Issue sheet', 'New work'];
  const tickets = (p.tickets || []).map((t, i) => {
    const key = `<input type="hidden" name="index" value="${i}">`;
    const controls = t.status === 'draft' && active
      ? form('open', 'Confirm classification', key + select('tag', 'Category', [t.tag, ...tags.filter((tag) => tag !== t.tag)]))
      : t.status === 'open' ? form('resolve', 'Close ticket', key + input('notes', 'Resolution or separate quote reference')) : '';

    return `<li>${escape(t.ref)} · ${escape(t.title)} · ${t.tag} · ${t.status}
      ${t.status === 'closed' ? escape(t.resolution) : ` · ${t.due <= now ? 'Overdue' : 'Due'} ${time(t.due)} UK`}
      ${controls}</li>`;
  }).join('');
  const service = active ? `<p>Response terms · ${escape(p.terms.response)}. Quote new work separately.</p>
    ${form('ticket', 'Draft ticket', input('ref', 'Ticket reference') + input('title', 'Short summary') +
      input('due', 'Respond by (UTC)', 'datetime-local'))}
    <h3>Issue sheets</h3><p>${allowance(p, now).remaining} minutes left. Quote excess first. Unused minutes expire.</p>
    ${form('minutes', 'Record included time', input('ref', 'Unique update reference') + input('minutes', 'Minutes', 'number'))}` : '';
  const exit = !p.end ? form('notice', 'Record notice today',
    '<label><input type="checkbox" required name="confirmed" value="yes"> One calendar month’s notice received today</label>')
    : `<p>Service ends ${time(p.end)} UK. Revoke document access by ${time(p.revokeDue)} UK.</p>
      ${!active && !p.exit ? form('exit', 'Record export and cancellation', input('evidence', 'External reference')) : ''}
      ${p.exit && !p.revocation && now >= p.revokeDue ? form('revoke', 'Record revocation', input('evidence', 'Access removal reference')) : ''}`;

  return `<section><h2>Support</h2><ol>${tickets}</ol>${service}<h3>Offboarding</h3>
    <p>Manage Stripe, export and access externally. These actions record progress only.</p>${exit}</section>`;
}

export async function projectRoute(request, id, db, actor) {
  const headers = { 'Cache-Control': 'private, no-store' };

  if (!actor || !validSource(id) || !id.startsWith('booking:')) {
    return new Response(null, { status: 404, headers });
  }

  if (request.method === 'POST') {
    try {
      if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
        return new Response(null, { status: 415, headers });
      }

      await saveProject(db, actor, id, new URLSearchParams(await boundedText(request.body, 12000)));
      return new Response(null, { status: 303, headers: { ...headers, Location: '/crm?project=' + id } });
    } catch {
      return new Response('Project changed or action unavailable. Reload and check the current stage and values.', { status: 409, headers });
    }
  }

  const row = await db.collection('opportunities').findOne({ _id: id });
  const terms = projectTerms(row);

  if (!terms) {
    return ownerPage('<a href="/crm">← Owner workspace</a><h1>Project unavailable</h1><p>Check the approved quote and won client status.</p>');
  }

  const form = (action, label, fields = '') => `<form method="post" autocomplete="off">
    <input type="hidden" name="version" value="${projectVersion(row)}">${fields}
    <button name="action" value="${action}">${label}</button></form>`;
  const p = row.project;

  return ownerPage(`<div class="project"><a href="/crm?brief=${id}">← Call brief</a>
    <h1>${escape(terms.customer)}</h1><strong>Private project · Quote v${terms.version}</strong>
    <p>${escape(terms.scope)}</p><p>Acceptance · ${escape(terms.acceptance)}</p>
    ${onboarding(p, form)}
    ${p?.ready ? delivery(p, form) : ''}
    ${p?.ready ? handover(p, form) : ''}
    ${p?.handover ? support(p, form) : ''}
    </div>`, styles);
}
