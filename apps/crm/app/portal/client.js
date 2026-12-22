import { escape } from '../guidance.js';
import { portalOverview } from '../../../portal/app/onboarding/overview.js';
import { loginConnections } from '../../../../packages/crm/server/client-login.js';

export function welcome(env = process.env) {
  const providers = loginConnections(env);
  const methods = [
    providers.google && '<button name="provider" value="google">Continue with Google</button>',
    providers.microsoft && '<button name="provider" value="microsoft">Continue with Microsoft</button>',
    '<button name="provider" value="passkey">Use a saved passkey</button>',
  ].filter(Boolean).join('');

  return `<p>Use the work account you registered with William.</p>
    <form method="post" action="/portal/auth/start">${methods}</form>
    ${providers.google || providers.microsoft ? '<p>Work accounts require a second verification step.</p>' : ''}
    <details><summary>Activate your invitation</summary>
    <p>Paste the code from William and use the invited email address. Your code works once within 24 hours.</p>
    <form method="post" action="/portal/auth/start">
    <label>Invitation code<input type="password" name="code" required minlength="22" maxlength="64"
      autocomplete="one-time-code" autocapitalize="none" spellcheck="false"></label>
    ${providers.register ? '<button name="provider" value="register">Create a passkey on this device</button>' : ''}
    ${methods}</form></details>
    <details><summary>Lost access?</summary><p>Contact William for an identity check. Never send passwords or access codes.</p>
    <a href="mailto:hello@william-purnell.com">Get sign-in help</a></details>`;
}

export function clientPanel(view) {
  const overview = portalOverview(view) + (view.downloads || []).map(({ ref, label }) =>
    `<form method="post" action="/portal/auth/start">
      <button name="download" value="${escape(ref)}">Download PDF · ${escape(label)}</button></form>`).join('');

  if (view.reader) {
    return '<p>Read-only access · Published project updates</p>' + overview;
  }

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

  const complete = view.requests.filter((item) => ['approved', 'waived'].includes(item.status)).length;
  const waiting = view.requests.filter((item) => item.requested).length;
  const progress = view.requests.length ? `<section><h2>Getting started</h2>
    <label>${complete} of ${view.requests.length} items confirmed
    <progress max="${view.requests.length}" value="${complete}"></progress></label>
    <p>${waiting ? '<a href="#requests">Review outstanding requests (' + waiting + ')</a>' : 'No action needed right now.'}</p></section>` : '';

  return progress + overview + `<p id="requests">Use the agreed secure folder for files. Leave out passwords, links and confidential data.</p>
    <h2>Requested information</h2><ul>${requests}</ul>
    ${demo ? '<h2>Review demo · ' + escape(demo.label) + '</h2>' + (demo.decision ? escape(demo.decision.value)
      : form('decision', 'Decision for this version', demo.hash,
        '<select required name="text"><option value="">Choose</option><option>Approve</option><option>Request changes</option></select>')) : ''}
    ${view.support ? '<h2>Support</h2><ul>' + tickets + '</ul>' + form('ticket', 'Describe a new issue') : ''}`;
}
