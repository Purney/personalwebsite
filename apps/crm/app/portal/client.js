import { escape } from '../guidance.js';
import { portalOverview } from '../../../portal/app/onboarding/overview.js';

export const welcome = `<p>Returning client? Continue with your saved passkey.</p>
  <details><summary>Activate your invitation</summary>
  <form method="post" action="/portal/auth/start">
  <label>Private invitation code <input type="password" name="code" required minlength="64" maxlength="64" autocomplete="off"></label>
  <button>Verify with my passkey</button></form></details>`;

export function clientPanel(view) {
  const overview = portalOverview(view) + (view.downloads || []).map(({ ref, label }) =>
    `<form method="post" action="/portal/auth/start">
      <button name="download" value="${escape(ref)}">Download PDF · ${escape(label)}</button></form>`).join('');

  if (view.documentsOnly) {
    return overview;
  }

  function form(action, label, index, choices) {
    return `<form action="/portal/auth/start" method="post">
      <input type="hidden" name="version" value="${view.version}">
      <input type="hidden" name="action" value="${action}">
      ${index === undefined ? '' : '<input type="hidden" name="index" value="' + escape(index) + '">'}
      <label>${escape(label)} ${choices || '<input name="text" required maxlength="500">'}</label>
      <button>Submit for review</button></form>`;
  }

  const requests = view.requests.map((item, i) => `<li>${escape(item.title)} · ${escape(item.status)}
    ${item.requested ? form('input', 'Add a note for William', i) : ''}</li>`).join('');
  const tickets = view.messages.map((item, i) => `<li>${escape(item.title)} · ${escape(item.status)}
    ${(item.conversation || []).map((entry) => '<p>' + escape(entry.author) + ' · ' + escape(entry.text) + '</p>').join('')}
    ${item.status === 'closed' ? '' : form('reply', 'Your reply', i)}</li>`).join('');
  const demo = view.demo;

  return overview + `<p>Use the agreed secure folder for files. Leave out passwords, links and confidential data.</p>
    <h2>Requested information</h2><ul>${requests}</ul>
    ${demo ? '<h2>Review demo · ' + escape(demo.label) + '</h2>' + (demo.decision ? escape(demo.decision.value)
      : form('decision', 'Decision for this version', demo.hash,
        '<select required name="text"><option value="">Choose</option><option>Approve</option><option>Request changes</option></select>')) : ''}
    ${view.support ? '<h2>Support</h2><ul>' + tickets + '</ul>' + form('ticket', 'Describe a new issue') : ''}`;
}
