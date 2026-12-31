import { escape } from '../guidance.js';
import { portalOverview } from '../../../portal/app/onboarding/overview.js';

function maintenancePanel(view, form) {
  if (!view.maintenance) {
    return '';
  }

  const { plan, reset, review, services } = view.maintenance;
  const date = (value) => new Date(value).toLocaleDateString('en-GB', { dateStyle: 'medium', timeZone: 'Europe/London' });
  const price = (plan.fee / 100).toFixed(2);
  return `<section><h2>${escape(plan.name)} · £${price}/month</h2>
    <p>Hosting, maintenance, security updates and monitoring included.</p>
    <p>${escape(plan.email)} email support · Initial response within ${escape(plan.response)}
    ${plan.duration ? ' · ' + escape(plan.calls) + ' calls of ' + plan.duration + ' minutes' : ''}</p>
    ${plan.data ? '<p>' + escape(plan.frequency) + ' data corrections' +
      (['monthly', 'weekly', 'fortnightly'].includes(plan.frequency.toLowerCase()) ? ' · Next review target ' + date(review) : '') + '</p>' : ''}
    ${services.length ? '<ul>' + services.map((s) =>
      '<li>' + escape(s.name) + ' · ' + s.remaining + ' of ' + s.minutes + ' minutes left</li>').join('') +
      '</ul><p>Allowances reset on ' + date(reset) + '. Unused minutes expire.</p>' : ''}
    <details><summary>Request a plan change</summary>
    <p>William will review your request. Billing stays unchanged until you agree new terms for a future billing cycle.</p>
    ${form('ticket', 'How should your service change?', undefined,
      '<input required name="text" maxlength="500" value="Maintenance plan change requested — ">')}</details></section>`;
}

function requestStatus(item) {
  if (item.requested) {
    return item.status === 'rejected' ? 'Update needed' : 'Your input needed';
  }

  if (item.status === 'received' || item.status === 'submitted') {
    return 'Awaiting review';
  }

  if (item.status === 'approved') {
    return 'Approved';
  }

  return item.status === 'waived' ? 'Not required' : 'With William';
}

const instructions = new Map([
  ['Confirm the project contact', 'Tell William which role will coordinate the project. For example, “Our practice manager will be the main contact.”'],
  ['Describe the drawing register you use', 'How do you track issued drawings? For example, “We keep an Excel register for each project.”'],
  ['Confirm the sample drawings are ready', 'Confirm when the sample PDFs are ready in the agreed folder.'],
  ['Issue sheets', 'Place a representative issue sheet in the agreed folder. Tell William which format you use.'],
  ['Drawing register', 'How do you track issued drawings? For example, “One Excel register per project, with a revision column.”'],
  ['Sample drawings', 'Put a few representative PDFs in the agreed folder and confirm how many are ready.'],
  ['Title blocks', 'Which details appear in the title block? For example, drawing number, title and revision.'],
  ['Path patterns', 'Describe the folder order using placeholders only. For example, “Client, project number, drawings”.'],
  ['Revision rules', 'How do you identify the current version? For example, “The highest revision in the issue sheet.”'],
  ['Permissions', 'Which roles should have access? Use role names only.'],
  ['Search terms', 'Give an example of a search someone would try, such as “flat roof parapet”.'],
  ['Workflow map', 'Describe the trigger, main steps and expected result in a sentence.'],
  ['Approved sample', 'Confirm when a sanitised example is ready in the agreed folder.'],
  ['Field mapping', 'Which information moves between systems? List the field names only.'],
]);

function projectFocus(view, respond) {
  const { requests, demo } = view;
  const waiting = requests.filter((item) => item.requested);
  const received = requests.filter((item) => ['received', 'submitted'].includes(item.status)).length;
  const approved = requests.filter((item) => item.status === 'approved').length;
  const total = received + approved + waiting.length;
  const progress = total ? `<label>${received + approved} of ${total} ${total === 1 ? 'item' : 'items'} submitted
    <progress max="${total}" value="${received + approved}"></progress></label>` : '';
  const milestones = view.milestones?.length ? '<a href="#milestones">View milestones</a>' : '';

  if (demo && !demo.decision) {
    return `<small>Decision needed</small><h2>Review ${escape(demo.label)}</h2><a href="#demo">Review demo</a>`;
  }

  if (waiting.length) {
    const update = waiting[0].status === 'rejected';
    return `<small>${update ? 'Update needed' : 'Your next step'}</small>${progress}
      ${respond(waiting[0], requests.indexOf(waiting[0]))}
      <p>${waiting.length > 1 ? 'You can return to finish the other items later.' :
        'After this, William will review your information.'}</p>`;
  }

  if (view.support) {
    return '<small>Support</small><h2>Your service is active</h2><a href="#support">Get support</a>';
  }

  if (demo?.decision) {
    const next = demo.decision.value === 'Request changes' ? 'William will review the changes you requested.' :
      'William will confirm the next project milestone.';
    return `<small>Demo review</small><h2>Decision received</h2><p>${next}</p>${milestones}`;
  }

  if (received) {
    return `<small>Awaiting review</small><h2>Information submitted</h2>${progress}
      <p>Thanks, you’ve sent everything we need for now.</p>
      <h3>What happens next?</h3>
      <p>William will review your information. If anything needs updating, you’ll see a request here.</p>
      <p>Once everything is approved, William will plan the work and share progress in <strong>Project milestones</strong>.</p>
      ${milestones}`;
  }

  if (requests.length && requests.every((item) => ['approved', 'waived'].includes(item.status))) {
    return `<small>Project setup</small><h2>Checklist approved</h2>
      <p>William will share progress here. When your demo is ready, you’ll be able to review it and request changes.</p>${milestones}`;
  }

  return `<small>Project setup</small><h2>Next step with William</h2>
    <p>There’s nothing for you to send right now. Check back here for project updates and new requests.</p>${milestones}`;
}

export function clientPanel(view) {
  const project = view.projectKey ? `<input type="hidden" name="project" value="${escape(view.projectKey)}">` : '';
  const hasUpdates = ['inputs', 'tickets', 'documents', 'milestones', 'meetings'].some((key) => view[key]?.length);
  const overview = (hasUpdates ? portalOverview(view, true) : '') + (view.downloads || []).map(({ ref, label }) =>
    `<form method="post" action="/portal/auth/start">${project}
      <button name="download" value="${escape(ref)}">Download PDF · ${escape(label)}</button></form>`).join('');

  if (view.reader) {
    return '<p>Read-only access · Published project updates</p>' + overview;
  }

  if (view.documentsOnly) {
    return overview || '<p>Document access only. No documents are currently shared.</p>';
  }

  function form(action, label, index, choices) {
    return `<form action="/portal/auth/start" method="post">${project}
      <input type="hidden" name="version" value="${view.version}">
      <input type="hidden" name="action" value="${action}">
      ${index === undefined ? '' : '<input type="hidden" name="index" value="' + escape(index) + '">'}
      <label>${escape(label)} ${choices || '<input name="text" required maxlength="500">'}</label>
      <button>${{ decision: 'Submit decision', input: 'Submit answer', ticket: 'Request support', reply: 'Send reply' }[action]}</button></form>`;
  }

  function respond(item, index) {
    const hint = instructions.get(item.title) || 'Tell William what is ready or what you need help with.';
    return `<h2>${escape(item.title)}</h2><p>${escape(hint)}</p>
      ${form('input', 'Your answer', index)}
      <span class="privacy-note">Keep files in the agreed folder. Leave out passwords, links and confidential details.</span>`;
  }

  const first = view.demo && !view.demo.decision ? -1 : view.requests.findIndex((item) => item.requested);
  const requests = view.requests.map((item, i) => {
    const label = `<strong>${escape(item.title)}</strong><span>${requestStatus(item)}</span>`;
    const content = !item.requested ? label : i === first ? `<a href="#next-request">${label}</a>` :
      `<details><summary>${label}</summary>${respond(item, i)}</details>`;
    return '<li>' + content + '</li>';
  }).join('');
  const tickets = view.messages.map((item, i) => `<li>${escape(item.title)} · ${escape(item.status)}
    ${(item.conversation || []).map((entry) => '<p>' + escape(entry.author) + ' · ' + escape(entry.text) + '</p>').join('')}
    ${item.status === 'closed' ? '' : form('reply', 'Your reply', i)}</li>`).join('');
  const demo = view.demo;

  const note = view.preview ? '<p>Sample project · Only submission status is saved. No replies are sent for review.</p>' : '';
  const stages = ['Setup', 'Build', 'Demo', 'Support'];
  const current = view.support ? 3 : demo ? 2 : view.inDelivery ? 1 : 0;
  const welcome = `<div class="project-stage">${view.company ? '<strong>Welcome, ' + escape(view.company) + '</strong>' : '<strong>Welcome to your project</strong>'}
    <ol aria-label="Project stages">${stages.map((stage, i) =>
      `<li${i === current ? ' aria-current="step"' : ''}>${stage}</li>`).join('')}</ol></div>`;
  const focus = `<section class="focus" id="next-request">${projectFocus(view, respond)}</section>`;
  const review = demo ? '<section id="demo"><h2>Demo · ' + escape(demo.label) + '</h2>' +
    (demo.decision ? escape(demo.decision.value) : form('decision', 'Decision for this version', demo.hash,
      '<select required name="text"><option value="">Choose</option><option>Approve</option><option>Request changes</option></select>')) + '</section>' : '';
  const inputs = requests ? '<section id="requests"><h2>Setup checklist</h2><ul>' + requests + '</ul></section>' : '';
  const support = view.support ? '<section id="support"><h2>Support</h2><ul>' + tickets +
    '</ul>' + form('ticket', 'Describe a new issue') + '</section>' : '';

  const setup = !demo && !view.support && inputs;
  const body = setup ? '<div class="setup-grid">' + focus + inputs + '</div>' : focus + review + maintenancePanel(view, form) + support + inputs;

  return welcome + note + body + overview;
}
