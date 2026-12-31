import { ownerProject } from '../../../packages/crm/server/private-fields.js';
import { verifyOwner } from './verify-owner.js';
import { allowance, deliverySummary, planSteps, portalDraft, portalSections, projectTerms, projectVersion, saveProject, settlement } from '../../../packages/crm/server/live-project.js';
import { overviewStyles, portalOverview } from '../../portal/app/onboarding/overview.js';
import { liveConfigured, liveReport } from '../../../packages/crm/server/stripe-live.js';
import { digest } from '../../../packages/crm/server/commercial.js';
import { validSource } from '../../../packages/crm/server/live-research.js';
import { boundedText, matchRecording, excerpts } from '../../../packages/crm/server/recording-review.js';
import { clientMode, grantExisting, issueCode } from '../../../packages/crm/server/client-area.js';
import { newProjectForm } from './quote.js';
import { sendInvitation } from '../../../packages/crm/server/client-mail.js';
import { management } from './client-management.js';
import { publishPdf } from '../../../packages/crm/server/client-documents.js';
import { actionBar, paymentEvidence } from './pipeline.js';
import { ownerPage } from './dashboard.js';
import { escape, time } from './guidance.js';

const styles = overviewStyles + `
.project{max-width:66rem;overflow-wrap:anywhere}
.board{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));gap:.75rem}
.board ul{padding:0;list-style:none}
.board li{border-left:3px solid #7896be;background:#090f1d;padding:.8rem;margin-bottom:.75rem}
.board li strong{display:block;color:#a3e1d6}
.project section{background:var(--panel);border:1px solid #344462;border-radius:.7rem;padding:1.2rem;margin:1.2rem 0}
.project input:not([type=checkbox]),.project select{padding:.6rem;width:100%;background:#050a17;color:inherit;border:1px solid #8395ae;font:inherit}
.project label{display:block;margin:.65rem 0}
.project button{padding:.6rem .85rem;margin:.4rem .3rem .4rem 0;background:var(--accent);color:#050a17;font-weight:bold}
.project summary{cursor:pointer;padding:.55rem 0}
@media print{
  body:has(.handover-sheet) *:not(:has(.handover-sheet),.handover-sheet,.handover-sheet *){display:none!important}
  body:has(.handover-sheet),body:has(.handover-sheet) *{background:white!important;color:black!important;border:none!important}
}
.project .project-view section{margin:0;background:#0b1525}
.project .draft-item{display:flex;align-items:center;justify-content:space-between;gap:1rem}
.project .draft-item button{background:transparent;color:var(--accent)}
.project .draft-item p{min-width:0}
.project .draft-item small{margin:0}
.project #preview{border-top:3px solid #75d9bf}
.project .portal-jump a{font-size:.9rem}
.project #support{border-radius:0;border-top:3px solid var(--accent)}
#support h2{margin:.2rem 0}
#support .queue{list-style:none;padding:0}
#support .case{padding:1rem 0;border-top:1px solid var(--line)}
#support .case h3{margin:.45rem 0;font-size:1.22rem}
#support .case p{margin:.5rem 0}
#support .case small{display:block;color:var(--accent);font-size:.85rem}
#support .case .urgent{color:#ffbc9c}
#support summary{font-weight:600;min-height:44px}
#support .case details{border-top:1px solid var(--line);margin-top:.65rem}
#support .case .reply{padding:.9rem;background:var(--ink);border-left:2px solid var(--accent);user-select:all}
#support .case .secondary button{color:var(--muted);background:none;border:1px solid #657898}
#support meter{width:100%;height:1rem}
#support .case h3{color:var(--paper);line-height:1.35}
#support .case summary{border:0}
#support .case small{font-weight:600}
#support .service-links{display:flex;flex-wrap:wrap;align-items:center;gap:.65rem 1rem}
#support .service-links summary{color:var(--accent)}
#support .service-links details[open]{flex-basis:100%}
@media(min-width:54rem){
  #support .support-grid{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:2rem}
  #support .terms{border-left:1px solid var(--line);padding-left:1.6rem}
}
`;

function previewPanel(project, form) {
  const draft = portalDraft(project, Date.now());

  if (!draft) {
    return '<section id="preview"><h2>Portal preview closed</h2><p>The document access period has ended.</p></section>';
  }

  const editor = draft.documentsOnly ? '' : form('portal-add', 'Add to private preview',
    `<label>Show under<select name="section">${Object.entries(portalSections).map(([key, label]) =>
      `<option value="${key}">${label}</option>`).join('')}</select></label>
    <label>Client-facing update<input name="title" required maxlength="140" aria-describedby="update-help"></label>
    <small id="update-help">Use a short description such as “Issue sheet received”. Leave out links, paths, email addresses and private notes. Up to 60 updates.</small>`);
  const items = (project.portalDraft || []).map((item, index) => {
    if (draft.documentsOnly && item.section !== 'documents') {
      return '';
    }

    const category = item.section === 'meetings' ? 'Meeting · ' + time(item.at) + ' UK' : portalSections[item.section];
    return `<div class="draft-item"><p><small>${category}</small><br>${escape(item.title)}</p>
      ${form('portal-remove', 'Remove from preview', `<input type="hidden" name="index" value="${index}">`)}</div>`;
  }).join('');

  return `<section id="preview"><h2>Client portal preview</h2>
    <p>Only you can see this draft. Adding an update does not invite anyone, publish files or send a message.</p>
    ${editor}${draft.documentsOnly ? '' : '<details><summary>Add a scheduled meeting</summary>' +
      '<p>Use the existing calendar invitation. Publishing shows the title and UK time to all project contacts. It does not schedule a call.</p>' +
      form('portal-meeting', 'Preview meeting', input('title', 'Meeting title') + input('start', 'Start time (UTC)', 'datetime-local')) + '</details>'}
    ${items ? '<details><summary>Manage preview updates</summary>' + items + '</details>' : ''}
    <h3>Client view</h3>${portalOverview(draft)}</section>`;
}

export function depositStatus(row, rows) {
  const quote = row.quote;

  if (!quote?.id || !quote.signature?.hash || quote.signature.hash !== quote.approval?.hash) {
    return 'Check the signed agreement before onboarding.';
  }

  const deposits = rows.filter((entry) => entry.stage === 'deposit' && entry.agreement === digest(quote.id));
  const deposit = deposits[0];
  const signed = quote.versions?.find((version) => version.hash === quote.signature.hash)?.terms || quote.terms;

  if (deposits.length !== 1 || deposit.state !== 'Matched' || deposit.quoteHash !== quote.signature.hash ||
      !Number.isSafeInteger(deposit.amount) || deposit.amount !== signed?.deposit) {
    return 'Deposit unconfirmed. Review the payment evidence before sharing access.';
  }

  return 'Deposit matched to this agreement in the CRM payment records.';
}

function accessPanel(row, report) {
  let status = 'Live payment records unavailable. Check the deposit in Payments.';

  if (report) {
    status = depositStatus(row, report.rows);
  }

  return `<section><h2>Client access</h2><p>${status}</p>
    ${clientMode() ? '<p>Activation requires a verified work address and approved MFA or a passkey.</p>' : '<p>Real invitations are off. A checklist or preview never grants access.</p>'}
    ${row.project?.driveChecked && /^[a-zA-Z0-9_-]+$/.test(row.project.driveId)
      ? `<p><a href="https://drive.google.com/drive/folders/${row.project.driveId}" rel="noreferrer">Open private client folder</a>
      · Checked at creation ${time(row.project.driveChecked)} UK. Verify permissions before adding files.</p>` : ''}
    <a href="/crm?quote=${row._id}">Review agreement and payments →</a></section>`;
}

function onboarding(p, form) {
  if (!p) {
    return `<section><h2>Open an internal project</h2>
      ${form('start', 'Create checklist', '<label><input type="checkbox" required name="confirmed" value="yes"> I checked the signed agreement and deposit externally against this quote version.</label>')}
      <p>This records your check only. No portal, payment status or invitation changes.</p></section>`;
  }

  const outstanding = p.inputs.filter((item) => ['requested', 'rejected'].includes(item.status) && item.owner !== 'William');
  const reminder = outstanding.length ? `<details><summary>Review client reminder</summary>
    <p>To keep your project moving, please add the following to your restricted project folder and let me know when they’re ready.</p>
    <ul>${outstanding.map((item) => '<li>' + escape(item.title) + '</li>').join('')}</ul>
    <p>Please leave sensitive documents out of email. If anything is unavailable, let me know so we can agree an alternative.</p>
    <small>Copy after review. Nothing is sent automatically.</small></details>` : '';
  const list = p.inputs.map(({ title, status, reason, due, owner, clientNote }, i) => {
    const index = `<input type="hidden" name="index" value="${i}">`;
    const explain = index + '<label>Reason<input name="reason" required maxlength="300"></label>';
    const controls = status === 'received' ? form('approved', 'Approve input', index) + form('rejected', 'Reject input and record reason', explain)
      : form('received', 'Mark input received', index) + form('waived', 'Waive requirement and record reason', explain);

    return `<details><summary>${escape(title)} · ${status}${status === 'requested' && due < Date.now() ? ' · overdue' : ''}</summary>
      ${clientNote ? '<p>Client note · ' + escape(clientNote) + '</p>' : ''}
      <p>Responsible · ${escape(owner || (status === 'received' ? 'William' : 'Client'))} · Review by ${time(due)} UK. ${escape(reason || '')}</p>
      ${['approved', 'waived'].includes(status) ? '' : controls + form('assign-input', 'Update responsibility and deadline',
        index + select('owner', 'Responsible party', ['Client', 'William']) + input('due', 'New deadline (UTC)', 'datetime-local'))}</details>`;
  }).join('');
  const complete = p.inputs.every((item) => ['approved', 'waived'].includes(item.status));

  return `<section id="onboarding"><h2>Client inputs</h2><p>${p.inputs.filter((item) => ['approved', 'waived'].includes(item.status)).length} of ${p.inputs.length} reviewed.
    Keep files in the restricted Workspace folder. Record status only.</p>${reminder}${list}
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
  const now = Date.now();
  const stats = deliverySummary(p, now);
  const latest = p.milestones?.at(-1);
  const planner = p.plan || p.finalAccepted ? '' : `<details><summary>Plan delivery from the signed offer</summary>
    <p>Add these five blocking tasks once. Estimates use calendar days from today and do not change the signed target.</p>
    <ol>${planSteps(p.terms.offer).map((step) => '<li>' + step + '</li>').join('')}</ol>
    ${form('plan', 'Add delivery plan', '<label>Estimated hours<input name="hours" type="number" min="1" max="10000" required></label><label>Calendar days<input name="days" type="number" min="5" max="730" required></label>')}</details>`;
  const lanes = { 'To do': [], 'In progress': [], 'Needs a quote': [], Complete: [] };

  for (const [index, task] of (p.tasks || []).entries()) {
    const lane = task.done ? 'Complete' : !task.blocking ? 'Needs a quote' : task.started ? 'In progress' : 'To do';
    const key = '<input type="hidden" name="index" value="' + index + '">';
    const quote = task.estimates?.at(-1);
    lanes[lane].push(`<li><strong>${task.kind}</strong> ${escape(task.title)}
    ${quote ? '<p>v' + task.estimates.length + ' · ' + quote.hours + 'h · £' + (quote.price / 100).toFixed(2) + ' · ' +
      escape(quote.impact) + (task.approval ? ' · Approved' : '') + '</p>' : ''}
    ${!task.blocking && !task.done && !p.finalAccepted ? form('scope', 'Estimate separately', key +
      input('hours', 'Additional hours', 'number') + input('impact', 'Impact on scope and timeline')) +
      (quote ? form('scope-approve', 'Approve for delivery', key + '<input type="hidden" name="hash" value="' +
        digest(quote) + '">' + input('evidence', 'Signed change reference')) : '') : ''}
    ${task.due ? ' · ' + (task.due < now && !task.done ? 'Overdue ' : 'Target ') + time(task.due) : ''}
    ${task.blocking && !task.done ? task.started ? ' · In progress' : form('begin', 'Start task',
      '<input type="hidden" name="index" value="' + index + '">') : ''}
    ${task.done ? ' · Closed' : form('done', task.blocking ? 'Mark complete' : 'Close request without authorising work',
      key)}</li>`);
  }

  const tasks = Object.entries(lanes).map(([label, items]) =>
    '<div><h3>' + label + ' · ' + items.length + '</h3><ul>' + items.join('') + '</ul></div>').join('');
  const demos = (p.milestones || []).map((m) =>
    `<li>v${m.version} · ${escape(m.label)} · ${escape(m.demo)} · ${escape(m.notes)}
    ${m.recording ? ' · Fathom recording ' + escape(m.recording) : ''}</li>`).join('');
  const costs = (p.costs || []).map((c) => `<li>${c.date} · ${escape(c.ref)} · ${c.kind} · £${(c.amount / 100).toFixed(2)}</li>`).join('');

  return `<section id="delivery"><h2>Delivery</h2>
    ${p.deployment?.checked ? '<p>Last deployment check · ' + time(p.deployment.checked) + ' UK · ' +
      (p.deployment.observed === 'healthy' ? 'Build verified' : 'Check failed. Investigate before handover.') + '</p>' :
      '<p>No automated deployment observation yet. Verify the build manually.</p>'}
    <progress aria-label="Completed delivery tasks" max="${stats.total || 1}" value="${stats.complete}"></progress>
    <p>${stats.complete} of ${stats.total} complete · ${stats.overdue} overdue · ${stats.changes} changes awaiting a separate quote</p>
    <p>${stats.hours.toFixed(1)} build hours logged (7 per costed day)${p.plan ? ' · ' + p.plan.hours + ' estimated' : ''}</p>
    ${planner}<div class="board">${tasks}</div><p>Quote changes separately. Closing a request does not approve new work.</p>
    ${p.finalAccepted ? '' : form('task', 'Add task', select('kind', 'Classification', ['Build', 'Defect', 'Change request']) + input('title', 'Task'))}
    <h3 id="demos">Demos</h3>
    ${p.finalAccepted ? '' : '<a href="https://calendar.google.com/calendar/render?action=TEMPLATE&amp;text=Project%20demo" target="_blank" rel="noopener noreferrer">Schedule demo in Google Calendar ↗</a>'}
    ${demos ? '<ol>' + demos + '</ol>' : ''}
    ${p.sharedDemo ? '<p>Client decision · ' + escape(p.sharedDemo.decision?.value || 'Pending') + '</p>'
      : latest && p.member && !p.finalAccepted && !p.end ? form('share-demo', 'Request decision',
        '<input type="hidden" name="hash" value="' + latest.hash + '"><label><input name="confirmed" type="checkbox" required value="yes">Publish the latest demo title and version to this client.</label>') : ''}
    ${latest?.recording ? form('review-demo', 'Read approved excerpts',
      '<input type="hidden" name="hash" value="' + latest.hash + '">' + input('start', 'Scheduled meeting start (UTC)', 'datetime-local') +
      '<label><input type="checkbox" name="approved" value="yes" required>I have permission to review recording ' +
      escape(latest.recording) + ' for this demo only.</label>') : ''}
    ${latest && !latest.recording ? form('demo-source', 'Attach reviewed reference only',
      input('recording', 'Fathom recording ID for v' + latest.version + ' (digits only, no import)') +
      '<input type="hidden" name="hash" value="' + latest.hash + '">') : ''}
    ${p.finalAccepted ? '' : form('demo', 'Record demo', input('title', 'Milestone') + input('build', 'Build reference') + input('decision', 'Reviewed decision'))}
    <h3>Deployment</h3><p>${escape(p.deployment?.version || 'No build recorded')} · ${escape(p.deployment?.health || 'Unchecked')} · Rollback ${escape(p.deployment?.rollback || 'Unavailable')}</p>
    ${form('release', 'Record build status', input('build', 'Release label only') + select('health', 'Health', ['healthy', 'down']))}</section>
    <section><h2>Delivery costs</h2><p>Internal labour · £50 per hour or £350 per day. Quote rates are separate.</p><ul>${costs}</ul>
    ${form('cost', 'Log cost', input('ref', 'Unique work reference') + input('date', 'Date', 'date') +
      select('kind', 'Basis', ['hours', 'day', 'hosting', 'provider', 'fees', 'processing']) + input('value', 'Hours, 1 for a day, or GBP for expenses'))}</section>`;
}

export function paymentDraft(row, report) {
  if (!row.quote?.id || !row.quote.signature?.hash || !report || report.unmatchedReversals) {
    return '';
  }

  const linked = report.rows.filter((item) => item.agreement === digest(row.quote.id) &&
    item.quoteHash === row.quote.signature.hash && item.stage === 'monthly');

  if (!linked.some((item) => item.unpaidRenewal === true || item.state === 'Payment failed')) {
    return '';
  }

  return `<details><summary>Review failed renewal · private draft</summary>
    <p>Check the latest invoice in Stripe before copying. Verify the recipient and payment link separately.</p>
    <blockquote>We couldn’t confirm your latest monthly service payment. Please check the invoice in Stripe and
    update your payment method there if needed. If you’ve already paid, let me know so I can check the record.
    Please never send card details by email.</blockquote></details>`;
}

async function handover(row, form, db) {
  const p = row.project;
  const bank = p.terms.method === 'BACS';
  const demo = p.milestones?.at(-1);
  let body = '<p>Complete blockers and record a healthy build matching the latest demo reference.</p>';

  if (p.handover) {
    const report = liveConfigured() ? await liveReport(db).catch(() => null) : null;
    body = `${bank ? '<a href="/crm?quote=' + row._id + '#billing">Review monthly BACS invoices</a>' : paymentDraft(row, report)}
      <article class="handover-sheet"><h3>Handover record · ${escape(p.terms.customer)}</h3>
      <p>Accepted build · ${escape(p.finalAccepted.build)} · ${time(p.finalAccepted.at)} UK</p>
      <p>Agreed acceptance · ${escape(p.terms.acceptance)}</p>
      <p>Handed over ${time(p.handover.at)} UK · Training · ${escape(p.handover.training)} · Support · ${escape(p.handover.support)}</p>
      <p>Response terms · ${escape(p.terms.response)} · Review · ${time(p.reviewDue)} UK</p>
      <p>Monthly service · £${(p.terms.monthly / 100).toFixed(2)} · ${bank ? 'BACS invoiced monthly from handover' : p.handover.reconciled ? 'Matched at handover' : 'External collection'}</p>
      </article><p>Use Print to save the handover record. Check the print preview for private details before sharing.</p>
      <details><summary>Handover note to copy</summary><p>Your project is now live on build ${escape(p.finalAccepted.build)}.
      We covered ${escape(p.handover.training)}. For help, contact ${escape(p.handover.support)}.
      We’ll review progress on ${time(p.reviewDue)} UK.</p></details>
      ${p.review ? `<details><summary>Testimonial request and consent record</summary>
        <p>What has changed for your team since launch? If you’re happy to share a short quote, please confirm exactly what I can publish and how to credit you.</p>
        <p>Last recorded decision · ${escape(p.permissions?.at(-1)?.decision || 'No permission recorded')}</p>
        ${p.end ? '' : form('permission', 'Record decision only', select('decision', 'Publication permission', ['refused', 'granted', 'withdrawn']) +
          input('reference', 'Evidence reference for exact wording and credit'))}</details>` : ''}
      ${p.review ? `<p>Reviewed · ${escape(p.review.notes)}</p>` : `<p>Review due ${time(p.reviewDue)} UK</p>${form('review', 'Record review', input('notes', 'Review outcome'))}`}`;
  } else if (p.finalAccepted) {
    if (bank || liveConfigured() || process.env.VERCEL_ENV === 'production') {
      const report = bank || liveConfigured() ? await liveReport(db).catch(() => null) : null;
      const missing = settlement(row, report);

      if (missing.length) {
        return `<section id="handover"><h2>Handover on hold</h2><p>Check payment evidence for ${missing.join(', ')}.
          ${bank ? 'Record cleared transfers against the signed invoices.' : 'Review the final invoice and subscription checkout.'}</p>
          <a href="/crm?quote=${row._id}">Review billing</a></section>`;
      }
    }

    body = `<p>Final acceptance recorded. Confirm the £${(p.terms.balance / 100).toFixed(2)} balance externally before handover.</p>
      ${form('handover', 'Record handover now', input('training', 'Setup and training completed') +
        input('support', 'Support contact role') + input('evidence', 'External verification reference only') +
        (bank ? '<label><input type="checkbox" name="confirmed" value="yes" required> I verified both implementation payments. Monthly BACS invoicing starts now.</label>' :
        '<label><input type="checkbox" name="confirmed" value="yes" required> I verified full payment, client authorisation and monthly service activation externally. This entry does not charge the client.</label>'))}`;
  } else if (demo && demo.demo === p.deployment?.version && p.deployment.health === 'healthy' &&
      !p.tasks?.some((task) => task.blocking && !task.done)) {
    body = (demo.requiresClientDecision || p.sharedDemo) && p.sharedDemo?.decision?.value !== 'Approve'
      ? '<p>Request approval from the current client or record a revised demo.</p>'
      : form('final', 'Record external final acceptance', `<input type="hidden" name="hash" value="${demo.hash}">` +
      input('evidence', 'Client acceptance reference for demo v' + demo.version));
  }

  return `<section id="handover"><h2>Handover</h2>${body}</section>`;
}

function serviceUpdates(p, form, { from, services }) {
  const picker = p.terms.services ? '<label>Service<select name="service">' + services.map((item) =>
    `<option value="${item.id}">${escape(item.name)} · ${item.remaining} min left</option>`).join('') + '</select></label>' : '';
  const fields = picker + input('ref', 'Unique update reference') + input('minutes', 'Total minutes', 'number');
  const extra = p.extra;
  const serviceName = (entry) => escape(services.find((item) => item.id === (entry.service ?? 'issue')).name);
  const history = (p.usage || []).map((item, index) => {
    const states = item.status === 'failed' ? ['reverted'] : ['applied', 'failed'];
    const record = ['applied', 'reverted'].includes(item.status) ? '' :
      form('update-status', 'Save update outcome', '<input type="hidden" name="index" value="' + index + '">' +
        select('status', 'Outcome', states) + input('reference', 'Version or rollback evidence'));

    return `<li>v${index + 1} · ${serviceName(item)} · ${escape(item.ref)} · ${item.minutes ?? item.included} min · ${item.status || 'Reserved'}
      ${(item.history || []).map((entry) => escape(entry.reference)).join(' · ')}${record}</li>`;
  });

  return `<h3 id="issue-time">Monthly allowances</h3><p>Unused minutes expire. Quote any extra time before starting.</p>
    ${extra ? `<p>Quote ${escape(extra.ref)} · ${serviceName(extra)} · ${extra.minutes - extra.included} extra minutes · £${(extra.price / 100).toFixed(2)}.
      No work reserved or billed.</p>
      ${from === extra.from ? form('authorise', 'Reserve approved work', input('evidence', 'External approval reference')) : 'Cycle changed. Discard and recalculate.'}
      ${form('discard', 'Discard estimate')}` : form('minutes', 'Reserve included time', fields) +
      '<details><summary>Estimate work above the allowance</summary>' + form('estimate', 'Calculate extra fee', fields) + '</details>'}
    <ol>${history.join('')}</ol>`;
}

function serviceSummary(p, now) {
  const { from, remaining, minutes } = allowance(p, now);
  const updates = (p.usage || []).filter((item) => item.from === from);
  const tickets = (p.tickets || []).filter((item) => item.at >= from && item.status !== 'draft');
  const extra = updates.reduce((total, item) => total + (item.price || 0), 0);

  return `<details><summary>Current service report · review before sharing</summary>
    <p>Since ${time(from)} UK · ${tickets.length} reviewed requests opened, ${tickets.filter((item) => item.status === 'closed').length} of these resolved.</p>
    <p>${updates.filter((item) => item.status === 'applied').length} updates applied.
      ${minutes - remaining} included minutes reserved or used · ${remaining} minutes remaining.
      Approved additional work · £${(extra / 100).toFixed(2)}. Check billing separately.</p></details>`;
}

function priority(ticket, now) {
  if (ticket.status === 'closed') {
    return 6;
  }

  if (ticket.escalated) {
    return 0;
  }

  if (ticket.due && ticket.due <= now && !ticket.replies?.length) {
    return 1;
  }

  if (ticket.needsReview) {
    return 2;
  }

  return ticket.status === 'draft' ? 3 : ticket.replies?.length ? 5 : 4;
}

function support(p, form) {
  const now = Date.now();
  const active = !p.end || now < p.end;
  const tags = ['Question', 'Defect', 'Hosting', 'Issue sheet', 'New work'];
  const queue = (p.tickets || []).map((t, i) => ({ t, i, rank: priority(t, now) }))
    .sort((a, b) => a.rank - b.rank || (a.t.due || Infinity) - (b.t.due || Infinity));
  const pending = queue.filter(({ t }) => t.status !== 'closed');
  const plan = active && now >= p.handover.at ? allowance(p, now) : null;
  const issue = plan?.services.find((item) => item.id === 'issue');

  function ticketCard({ t, i, rank }) {
    const key = `<input type="hidden" name="index" value="${i}">`;
    const draft = {
      'New work': 'I’ll check the scope and send a separate estimate for approval before starting.',
      Defect: 'Please share the steps to reproduce the issue and what you expected. Leave out confidential data.',
      Hosting: 'I’ll check service availability and update you with my findings.',
      'Issue sheet': issue?.remaining ? 'Please place the latest issue sheet in your restricted folder. I’ll check your remaining allowance before processing.' :
        'I’ll send a separate quote for your approval before processing the issue sheet.',
      Question: 'Could you confirm the outcome you’re trying to achieve so I can suggest the next step?',
    };
    const portal = active && p.member && t.client === p.member.id && t.status === 'open';
    const suggested = 'Thanks for getting in touch. ' + draft[t.tag];
    const controls = !active ? '' : t.status === 'draft'
      ? form('open', 'Confirm classification', key + select('tag', 'Category', [t.tag, ...tags.filter((tag) => tag !== t.tag)]) +
        (t.gmail ? '<label><input type="checkbox" name="verified" value="yes" required> I verified the sender and project in Gmail. Email subjects are untrusted.</label>' : '') +
        (!t.due ? input('due', 'Respond by (UTC)', 'datetime-local') : '')) +
        (t.gmail ? form('reject-mail', 'Discard draft and keep original email', key) : '')
      : t.status === 'open' ? `<details><summary>Review response draft</summary><p class="reply">${escape(suggested)}</p>
        ${portal ? form('client-reply', 'Publish reply in portal', key +
          '<label>Client-facing reply<input name="message" required maxlength="300" value="' + escape(suggested) + '"></label>' +
          '<label><input type="checkbox" required name="confirmed" value="yes">I reviewed this reply for the active client.</label>') :
          '<p>Copy and send manually. No email is sent here.</p>'}
        ${form('reply', 'Record sent reply', key + input('reference', 'External reply reference'))}</details>
        <div class="secondary">${t.escalated ? form('deescalate', 'Clear escalation', key) :
          form('escalate', 'Escalate for review', key)}</div>
        <details><summary>Resolve ticket</summary>${form('resolve', 'Close ticket', key +
          input('notes', 'Resolution or separate quote reference'))}</details>` : '';
    const coverage = t.tag === 'New work' ? 'Separate quote required' : t.tag === 'Issue sheet' ?
      (issue?.remaining ? 'Uses issue sheet allowance' : 'Separate quote required') :
      t.tag === 'Defect' ? 'Included within agreed scope' : 'Service support';
    const label = ['Escalated', 'Overdue', 'New client reply', 'Review draft', 'Awaiting reply', 'Replied', 'Closed'][rank];
    const history = [...(t.conversation || []), ...(t.replies || []).filter((entry) => entry.reference !== 'Portal')]
      .sort((a, b) => a.at - b.at);

    return `<li class="case"><small class="${rank < 2 ? 'urgent' : ''}">${label} · ${escape(t.tag)} · ${escape(t.ref)}</small>
      <h3>${escape(t.title)}</h3>
      ${t.status === 'closed' ? '<p>' + escape(t.resolution) + '</p>' : `<p>${!t.due ? 'Set deadline during review' :
        (t.replies?.length ? 'Original deadline' : 'Respond by') + ' · ' + time(t.due) + ' UK'}</p>
        <p>${t.status === 'draft' ? 'Suggested classification · ' : ''}${coverage}</p>`}
      ${t.needsReview && rank !== 2 ? '<strong>New client reply</strong>' : ''}
      ${history.length ? `<details${t.needsReview ? ' open' : ''}><summary>Conversation · ${history.length}</summary>
        ${history.map((entry) => '<p><b>' + escape(entry.author || 'External reply') + '</b> · ' + time(entry.at) +
          ' UK<br>' + escape(entry.text ?? entry.reference) + '</p>').join('')}</details>` : ''}
      ${controls}</li>`;
  }

  const closed = queue.slice(pending.length);
  const tier = p.terms.plan;
  const details = tier ? `<h3>${escape(tier.name)} · £${(tier.fee / 100).toFixed(2)}/month</h3>
    <p>${escape(tier.email)} email support${tier.duration ? ' · ' + escape(tier.calls) + ' calls of ' + tier.duration + ' minutes' : ''}
    ${tier.data ? ' · ' + escape(tier.frequency) + ' data corrections' : ''}</p>` : '';
  const service = active ? `${details}<p>Response terms · ${escape(p.terms.response || 'Check the agreement')}. Quote new work separately.</p>
    ${p.end ? '' : '<details><summary>Set response clock</summary>Use only for continuous hours agreed with this client. Use manual dates for working hours.' +
      form('response-hours', 'Save for future tickets', input('hours', 'Elapsed hours (0 restores manual dates)', 'number')) + '</details>'}
    ${now >= p.handover.at ? serviceSummary(p, now) : ''}
    ${plan?.minutes ? serviceUpdates(p, form, plan) : ''}` : '';
  const exit = !p.end ? form('notice', 'Record notice today',
    '<label><input type="checkbox" required name="confirmed" value="yes"> One calendar month’s notice received today</label>')
    : `<p>Service ends ${time(p.end)} UK. Revoke document access by ${time(p.revokeDue)} UK.</p>
      ${!active && !p.exit ? form('exit', 'Record export and cancellation', input('evidence', 'External reference')) : ''}
      ${p.exit && !p.revocation && now >= p.revokeDue ? form('revoke', 'Record revocation', input('evidence', 'Access removal reference')) : ''}`;

  return `<section id="support"><h2>Support · ${pending.length} active</h2><div class="support-grid"><div>
    ${plan?.services.map((item) => `<p>${escape(item.name)} · <b>${item.remaining} of ${item.minutes} minutes left</b>
      <meter min="0" max="${item.minutes}" value="${item.remaining}" aria-label="${escape(item.name)} minutes left"></meter></p>`).join('') ?? ''}
    ${active ? '<div class="service-links"><details><summary>New ticket</summary>' +
      form('ticket', 'Draft ticket', input('ref', 'Ticket or message reference') + input('title', 'Short summary') +
        (p.responseHours ? '<p>Due ' + p.responseHours + ' hours after entry.</p>' : input('due', 'Respond by (UTC)', 'datetime-local'))) + '</details>' +
      (plan?.minutes ? '<a href="#issue-time">Manage allowance</a>' : '') + '</div>' : ''}
    <ol class="queue">${pending.map(ticketCard).join('')}</ol>
    ${closed.length ? '<details><summary>Resolved · ' + closed.length + '</summary><ol class="queue">' +
      closed.map(ticketCard).join('') + '</ol></details>' : ''}
    </div><div class="terms">${service}<details${p.end ? ' open' : ''}><summary>Offboarding</summary>
    <p>${p.terms.method === 'BACS' ?
      'No new billing periods start on or after the service end date. Check outstanding invoices, exports and access.' :
      'Manage Stripe, export and access externally. These actions record progress only.'}</p>${exit}</details></div></div></section>`;
}

export async function projectRoute(request, id, db, actor, fresh = false) {
  const headers = { 'Cache-Control': 'private, no-store' };

  if (!actor || !validSource(id) || !id.startsWith('booking:')) {
    return new Response(null, { status: 404, headers });
  }

  if (request.method === 'POST') {
    try {
      if (request.headers.get('content-type')?.startsWith('multipart/form-data;')) {
        if (!fresh) {
          return ownerPage(verifyOwner('project=' + id, 'return and select your document again'));
        }

        await publishPdf(db, actor, id, request);
        return new Response(null, { status: 303, headers: { ...headers, Location: '/crm?project=' + id + '#preview' } });
      }

      if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
        return new Response(null, { status: 415, headers });
      }

      const fields = new URLSearchParams(await boundedText(request.body, 12000));

      if (!fresh && ['invite', 'grant-existing'].includes(fields.get('action'))) {
        return ownerPage(verifyOwner('project=' + id, 'return and confirm client access'));
      }

      if (fields.get('action') === 'review-demo') {
        const row = await db.collection('opportunities').findOne({ _id: id });
        const latest = row?.project?.milestones?.at(-1);
        const start = Date.parse(fields.get('start') + 'Z');
        const key = process.env.CRM_FATHOM_API_KEY;

        if (!key || process.env.VERCEL_ENV !== 'production' || !projectTerms(row) || !latest?.recording ||
            fields.size !== 5 || fields.get('approved') !== 'yes' || fields.get('version') !== projectVersion(row) ||
            fields.get('hash') !== latest.hash || !Number.isFinite(start) || start > Date.now()) {
          return new Response(null, { status: 403, headers });
        }

        const person = await db.collection('contacts').findOne({ _id: row.contactId });
        const match = await matchRecording({ _id: id, start }, person, key);

        if (!match || String(match.recording) !== latest.recording) {
          return new Response('No unique meeting match. Check the time, attendee and recording ID.', { status: 409, headers });
        }

        await db.collection('audit').insertOne({ actor, action: 'review-demo', reference: id, hash: latest.hash, at: new Date() });
        const notes = await excerpts(match, key);
        const lines = Object.entries(notes || {}).filter(([, values]) => values.length)
          .map(([topic, values]) => '<h2>' + escape(topic) + '</h2><ul>' +
            values.map((line) => '<li>' + escape(line) + '</li>').join('') + '</ul>').join('');
        return ownerPage(`<a href="/crm?project=${id}#delivery">← Delivery</a><h1>Demo v${latest.version}</h1>
          <p>Untrusted client excerpts for review. Verify against the recording before adding tasks. Nothing is saved.</p>
          ${lines || '<p>No matching excerpts.</p>'}`);
      }

      if (fields.get('action') === 'invite') {
        if (fields.get('delivery') === 'email') {
          const accepted = await sendInvitation(db, actor, id, fields);

          return ownerPage(`<h1>${accepted ? 'Invitation accepted by email provider' : 'Delivery needs review'}</h1>
            <p>Check the invitation status before replacing it.</p><a href="/crm?project=${id}#contacts">Return to client management</a>`);
        }

        const invitation = await issueCode(db, actor, id, fields);
        return ownerPage(`<h1>Private invitation</h1><p>Share only with ${escape(invitation.email)} via a verified channel.
          Open www.william-purnell.com/portal and enter this single-use code within 24 hours.</p>
          <code>${invitation.code}</code><p><a href="/crm?project=${id}">Return to project</a></p>`);
      }

      if (fields.get('action') === 'grant-existing') {
        await grantExisting(db, actor, id, fields);
      } else {
        await saveProject(db, actor, id, fields);
      }
      const action = fields.get('action');
      const target = action.startsWith('portal-') ? '#preview' :
        ['open', 'reply', 'ticket', 'client-reply', 'resolve', 'escalate', 'deescalate', 'reject-mail', 'response-hours'].includes(action)
          ? '#support' : ['minutes', 'estimate', 'authorise', 'discard', 'update-status'].includes(action) ? '#issue-time' : '';
      return new Response(null, { status: 303, headers: { ...headers, Location: '/crm?project=' + id + target } });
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
  if (row.project) {
    row.project = ownerProject(id, row.project);
  }

  const p = row.project;
  const report = await paymentEvidence(db, [row]);

  return ownerPage(`<div class="project"><a href="/crm?brief=${id}">← ${row.parentSource ? 'Project' : 'Call'} brief</a>
    <h1>${escape(terms.customer)}</h1><strong>${escape(terms.projectName || 'Private project')} · Quote v${terms.version}</strong>
    ${await newProjectForm(row, db)}
    ${actionBar(row, report)}
    <nav class="jump" aria-label="Project workflow"><a href="/crm?quote=${id}">Signed fees and billing</a>
      ${p ? '<a href="#contacts">Manage contacts</a><a href="#onboarding">Client inputs</a><a href="#preview">Portal preview</a>' : ''}
      ${p?.ready ? '<a href="#delivery">Delivery</a><a href="#handover">Handover</a>' : ''}
      ${p?.handover ? '<a href="#support">Support and offboarding</a>' : ''}</nav>
    ${p?.handover ? support(p, form) : ''}
    <p>${escape(terms.scope)}</p><p>Acceptance · ${escape(terms.acceptance)}</p>
    <div id="onboard">${accessPanel(row, report)}</div>
    ${await management(row, db, form)}
    ${!p && terms.method === 'BACS' && settlement(row, report).includes('deposit')
      ? '<p>Record the full deposit against the signed BACS invoice to start onboarding.</p>' : onboarding(p, form)}
    ${p?.ready ? delivery(p, form) : ''}
    ${p?.ready ? await handover(row, form, db) : ''}
    ${p ? previewPanel(p, form) : ''}
    ${p?.member && clientMode() && p.driveChecked && (!p.end || Date.now() < p.end) ? `
      <details><summary>Publish a reviewed PDF to ${escape(p.member.email)}</summary>
      <form method="post" enctype="multipart/form-data">
        <input type="hidden" name="version" value="${projectVersion(row)}">
        <label>Client-facing title<input name="label" maxlength="100" required></label>
        <label>PDF up to 3 MB<input type="file" name="pdf" accept="application/pdf" required></label>
        <label><input type="checkbox" required name="confirmed" value="yes">I’ve checked this file for malware, confidential content and the correct recipient.</label>
        <button>Upload and publish to this account</button></form></details>` : ''}
    ${(p?.downloads || []).map((entry) => '<p>' + escape(entry.label) + (entry.member === p.member?.id ? ' · Published' : ' · Access ended') +
      '</p>' + form('unpublish-pdf', 'Remove from portal only', '<input type="hidden" name="ref" value="' + entry.ref + '">')).join('')}
    ${p && clientMode() && !p.end && !p.revocation ? form('publish', 'Replace published updates',
      '<label><input type="checkbox" required name="confirmed" value="yes">I reviewed these updates for all contacts on this project.</label>') : ''}
    </div>`, styles, 'Client project');
}
