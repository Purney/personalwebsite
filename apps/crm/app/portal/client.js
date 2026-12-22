import { escape } from '../guidance.js';
import { portalOverview } from '../../../portal/app/onboarding/overview.js';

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

  const requests = view.requests.map((item, i) => `<li>${escape(item.title)} · ${escape(item.status)}
    ${item.requested ? form('input', 'Add a note for William', i) : ''}</li>`).join('');
  const tickets = view.messages.map((item, i) => `<li>${escape(item.title)} · ${escape(item.status)}
    ${(item.conversation || []).map((entry) => '<p>' + escape(entry.author) + ' · ' + escape(entry.text) + '</p>').join('')}
    ${item.status === 'closed' ? '' : form('reply', 'Your reply', i)}</li>`).join('');
  const demo = view.demo;

  const complete = view.requests.filter((item) => ['approved', 'waived', 'submitted'].includes(item.status)).length;
  const waiting = view.requests.filter((item) => item.requested).length;
  const outstanding = view.requests.find((item) => item.requested);
  const decision = demo && !demo.decision;
  const title = decision ? 'Review ' + escape(demo.label) : outstanding ? escape(outstanding.title) :
    view.support ? 'Your service is active' : complete < view.requests.length ? 'William is reviewing your information' : 'No action needed';
  const next = decision ? '<a href="#demo">Review demo</a>' : outstanding ? '<a href="#requests">View requests (' + waiting + ')</a>' :
    view.support ? '<a href="#support">Get support</a>' : '';
  const progress = view.requests.length && !view.support ? `<label>${complete} of ${view.requests.length} items ${view.preview ? 'submitted' : 'confirmed'}
    <progress max="${view.requests.length}" value="${complete}"></progress></label>` : '';
  const note = view.preview ? '<p>Sample project · Use fictional replies. Only submission status is saved.</p>' : '';
  const focus = `<section class="focus"><small>${decision ? 'Decision needed' : view.support ? 'Support' : waiting ? 'Getting started' : 'Project status'}</small>
    <h2>${title}</h2>${progress}${next}</section>`;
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
