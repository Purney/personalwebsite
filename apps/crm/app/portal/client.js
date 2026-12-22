import { escape } from '../guidance.js';
import { portalOverview } from '../../../portal/app/onboarding/overview.js';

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

function projectFocus(view) {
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
    return `<small>${update ? 'Update needed' : 'Getting started'}</small><h2>${escape(waiting[0].title)}</h2>
      ${progress}<a href="#requests">View requests (${waiting.length})</a>`;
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
  const hasUpdates = ['inputs', 'tickets', 'documents', 'milestones'].some((key) => view[key]?.length);
  const overview = (hasUpdates ? portalOverview(view, true) : '') + (view.downloads || []).map(({ ref, label }) =>
    `<form method="post" action="/portal/auth/start">
      <button name="download" value="${escape(ref)}">Download PDF · ${escape(label)}</button></form>`).join('');

  if (view.reader) {
    return '<p>Read-only access · Published project updates</p>' + overview;
  }

  if (view.documentsOnly) {
    return overview || '<p>Document access only. No documents are currently shared.</p>';
  }

  function form(action, label, index, choices) {
    return `<form action="/portal/auth/start" method="post">
      <input type="hidden" name="version" value="${view.version}">
      <input type="hidden" name="action" value="${action}">
      ${index === undefined ? '' : '<input type="hidden" name="index" value="' + escape(index) + '">'}
      <label>${escape(label)} ${choices || '<input name="text" required maxlength="500">'}</label>
      <button>${{ decision: 'Submit decision', input: 'Send note', ticket: 'Request support', reply: 'Send reply' }[action]}</button></form>`;
  }

  const requests = view.requests.map((item, i) => `<li>${escape(item.title)} · ${requestStatus(item)}
    ${item.requested ? form('input', 'Add a note for William', i) : ''}</li>`).join('');
  const tickets = view.messages.map((item, i) => `<li>${escape(item.title)} · ${escape(item.status)}
    ${(item.conversation || []).map((entry) => '<p>' + escape(entry.author) + ' · ' + escape(entry.text) + '</p>').join('')}
    ${item.status === 'closed' ? '' : form('reply', 'Your reply', i)}</li>`).join('');
  const demo = view.demo;

  const waiting = view.requests.some((item) => item.requested);
  const note = view.preview ? '<p>Sample project · Only submission status is saved. No replies are sent for review.</p>' : '';
  const focus = `<section class="focus">${projectFocus(view)}</section>`;
  const review = demo ? '<section id="demo"><h2>Demo · ' + escape(demo.label) + '</h2>' +
    (demo.decision ? escape(demo.decision.value) : form('decision', 'Decision for this version', demo.hash,
      '<select required name="text"><option value="">Choose</option><option>Approve</option><option>Request changes</option></select>')) + '</section>' : '';
  const inputs = requests ? '<section id="requests"><h2>Requested information</h2>' +
    (waiting ? '<p>Use the agreed secure folder for files. Leave out passwords, links and confidential data.</p>' : '') +
    '<ul>' + requests + '</ul></section>' : '';
  const support = view.support ? '<section id="support"><h2>Support</h2><ul>' + tickets +
    '</ul>' + form('ticket', 'Describe a new issue') + '</section>' : '';

  return focus + note + review + support + inputs + overview;
}
