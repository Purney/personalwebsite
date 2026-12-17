import { projectTerms, projectVersion, saveProject } from '../../../packages/crm/server/live-project.js';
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
    </div>`, styles);
}
