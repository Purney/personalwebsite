import { activate, invite, readiness } from '../../../../packages/crm/server/files.js';

export function onboarding({ deal, lead, now, action, escape }) {
  if (!deal.member) {
    const pending = deal.invite?.expires > now;
    const button = pending
      ? action('activate', 'Simulate verified work email, passkey and recovery', () =>
        activate(deal, { email: deal.contact, verified: true, passkey: true, recovery: true }, now))
      : action('invite', 'Approve fictional invitation', () => invite(deal, lead.id, now));

    return `<section><h2>Onboarding</h2><p>${escape(deal.contact)} · 24-hour invitation · delivery disabled</p>${button}</section>`;
  }

  if (!deal.folder) {
    return `<section><h2>Client files</h2>${action('folder', 'Simulate restricted folder check', () => {
      deal.folder = 'fixture-' + deal.member.agreement;
    })}</section>`;
  }

  const inputs = deal.inputs.map((input, i) => {
    const update = (key, title, status) => action(key + i, title + ' · ' + input.title, () => {
      input.status = status;
      input.at = now;
    });
    let controls = '';

    if (input.status === 'received') {
      controls = update('accept', 'Approve', 'approved') + update('reject', 'Reject', 'rejected');
    } else if (['requested', 'rejected'].includes(input.status)) {
      controls = update('receive', 'Record receipt', 'received') +
        `<details><summary>Waive input</summary>${action('waive' + i, 'Confirm waiver', ({ reason }) => {
          input.status = 'waived';
          input.reason = reason;
          input.at = now;
        }, { reason: ['Reason', ''] })}</details>`;
    }

    return `<li><b>${escape(input.title)}</b> · ${input.status}
      <small>${input.reason ? escape(input.reason) : escape(input.owner)}${controls && now >= input.due ? ' · Review overdue' : ''}</small>${controls}</li>`;
  });
  const complete = deal.inputs.every((item) => ['approved', 'waived'].includes(item.status));
  const ready = deal.ready ? 'Ready · ' + new Date(deal.ready.at).toISOString().slice(0, 10) +
    (deal.ready.target ? ' · Target ' + new Date(deal.ready.target).toISOString().slice(0, 10) : '')
    : complete ? action('ready', 'Confirm access, scope and readiness', () => readiness(deal, now)) : 'Waiting for inputs';

  return `<section><h2>Onboarding</h2>${ready}<details ${complete ? '' : 'open'}><summary>Input checklist</summary>
    <ol>${inputs.join('')}</ol></details></section>`;
}
