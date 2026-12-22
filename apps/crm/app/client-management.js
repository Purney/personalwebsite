import { escape, time } from './guidance.js';
import { clientPanel } from './portal/client.js';
import { available, clientMode, clientView, existingLogin, members } from '../../../packages/crm/server/client-area.js';

const confirm = '<label><input type="checkbox" name="confirmed" value="yes" required>I confirm this change.</label>';

function inviteForm(form, primary, pending, email) {
  const send = process.env.PORTAL_MAIL === 'enabled' && process.env.CRM_MAILGUN_KEY;
  const recipient = primary ? '<label>Additional contact’s work email<input name="reader" type="email" required maxlength="254" value="' +
    escape(pending?.email || '') + '"></label><p>Readers can see published lists only. They cannot approve demos, read private messages or download files.</p>' :
    '<input type="hidden" name="recipient" value="' + escape(email) + '">';
  const fields = recipient + '<label><input type="checkbox" name="confirm" value="yes" required>I verified this work address and approve access. Replace any pending invitation.</label>';
  const action = pending ? 'Replace invitation' : 'Invite client';

  return `<details><summary>${action}</summary>
    <p>Each invitation expires after 24 hours. Only one invitation per project can be pending.</p>
    ${send ? form('invite', pending ? 'Replace and send email' : 'Send welcome email',
      fields + '<input type="hidden" name="delivery" value="email"><label><input type="checkbox" name="reminder" value="yes">Send one reminder after 12 hours if unused</label>') : ''}
    <details><summary>Share a code yourself</summary>${form('invite', 'Generate private code', fields)}</details></details>`;
}

function recoveryControls(person, primary, form) {
  if (process.env.PORTAL_NATIVE_LIVE !== 'enabled') {
    return '';
  }

  if (!person.suspended) {
    return '<details><summary>Lost device or compromised account?</summary>' +
      '<p>Suspension blocks this contact and cancels the pending project invitation. Other contacts keep their access.</p>' +
      form('suspend-login', 'Suspend this sign-in', confirm +
        '<input type="hidden" name="member" value="' + escape(person.id) + '">') + '</details>';
  }

  return '<strong>Sign-in suspended</strong><p>Call a previously verified number and confirm the authorised contact. ' +
    'Check that the mailbox is secure. Share the replacement code privately on that call. This replaces any pending invitation.</p>' +
    form('invite', 'Generate recovery code', '<input type="hidden" name="recovery" value="' + escape(person.id) + '">' +
      (primary ? '' : '<input type="hidden" name="reader" value="' + escape(person.email) + '">') +
      '<label><input type="checkbox" name="callback" value="yes" required>I confirmed the contact independently by phone.</label>' +
      '<label><input type="checkbox" name="confirm" value="yes" required>I approve recovery for this email.</label>');
}

export async function management(row, db, form) {
  const p = row.project;
  const login = !p?.invitation && !p?.end && !p?.revocation && await existingLogin(db, row);
  const grant = login ? `<section id="existing-login"><h2>Add to existing portal</h2>
    <p>${escape(row.projectName || row.quote.versions.at(-1).terms.customer)} · ${escape(login.email)}</p>
    <p>Requires a signed agreement and matched deposit. No email will be sent.</p>
    ${form('grant-existing', 'Grant project access',
      '<input type="hidden" name="login" value="' + escape(login.id) + '">' +
      '<input type="hidden" name="email" value="' + escape(login.email) + '">' +
      '<label><input type="checkbox" required name="confirmed" value="yes"> I verified this contact can manage this project.</label>')}
    </section>` : '';

  if (!p) {
    if (login) {
      return grant;
    }

    if (!clientMode() || process.env.PORTAL_MAIL !== 'enabled' || !process.env.CRM_MAILGUN_KEY) {
      return '';
    }

    const person = await db.collection('contacts').findOne({ _id: row.contactId });

    if (!person?.email) {
      return '';
    }

    return `<section><h2>Start onboarding</h2><p>Create the checklist and send a single-use invitation to ${escape(person.email)}.
      The CRM checks the signed agreement and matched deposit first.</p>
      ${form('invite', 'Create project and email invitation',
        '<input type="hidden" name="recipient" value="' + escape(person.email) + '">' +
        '<input type="hidden" name="onboard" value="yes"><input type="hidden" name="delivery" value="email">' +
        '<label><input type="checkbox" name="confirm" value="yes" required>I verified this address and approve the invitation.</label>' +
        '<label><input type="checkbox" name="reminder" value="yes">Send one reminder after 12 hours if unused</label>')}
      </section>`;
  }

  if (!clientMode()) {
    return '<section id="contacts"><h2>Client management</h2><p>Test access only. Invitations and client emails are disabled.</p></section>';
  }

  const contact = await db.collection('contacts').findOne({ _id: row.contactId });
  const activity = await db.collection('audit').find({ reference: row._id,
    action: { $in: ['client-login-google', 'client-login-microsoft', 'client-login-passkey', 'client-login-totp',
      'client-invited', 'client-onboarded', 'client-activated', 'project-withdraw', 'project-remove-reader', 'project-cancel-invite',
      'project-suspend-login', 'recovery-approved'] },
  }).sort({ at: -1 }).limit(20).toArray();
  const people = members(p);
  const cards = people.map((person, index) => {
    const primary = person === p.member;
    const login = activity.find((event) => event.actor === person.id && event.action.startsWith('client-login-'));
    const view = !person.suspended && available(row, Date.now()) ? clientView(row, person.id, Date.now()) : null;
    const preview = view ? clientPanel(view).replaceAll(' id="', ' id="contact-' + index + '-')
      .replaceAll(' href="#', ' href="#contact-' + index + '-') : 'Access ended';

    return `<section><strong>${primary ? 'Project contact' : 'Reader'} · ${escape(person.email)}</strong>
      <p>${login ? 'Last recorded sign-in · ' + time(login.at) + ' UK' : 'No sign-in in recent activity'}</p>
      <details><summary>Preview this contact’s portal</summary><p>Preview only. All actions are disabled.</p>
      <fieldset disabled style="min-width:0">${preview}</fieldset></details>
      ${!p.end && !p.revocation ? recoveryControls(person, primary, form) : ''}
      ${primary ? '' : form('remove-reader', 'Remove this reader', confirm +
        '<input type="hidden" name="member" value="' + escape(person.id) + '">')}</section>`;
  }).join('');
  const pending = p.invitation;
  const history = activity.map((event) => {
    const person = people.find((item) => item.id === event.actor);
    return '<li>' + time(event.at) + ' UK · ' + escape(event.action.replaceAll('-', ' ')) +
      (person ? ' · ' + escape(person.email) : '') + '</li>';
  }).join('');

  return `<section id="contacts"><h2>Client management</h2>
    <p>Agreement contact · ${escape(contact?.email || 'Missing')}</p>${cards}
    ${pending ? '<p>' + (pending.expires > Date.now() ? 'Pending' : 'Expired') + ' · ' + escape(pending.email) +
      ' · ' + time(pending.expires) + ' UK · Delivery ' + escape(pending.delivery || 'manual') +
      (pending.followUp ? ' · Reminder ' + escape(pending.followUp) : '') + '</p>' +
      form('cancel-invite', 'Cancel pending invitation', confirm) : ''}
    ${grant || (!p.end && !p.revocation && people.length < 10 ? inviteForm(form, p.member, pending, contact?.email) : '')}
    ${p.member ? '<details><summary>Suspend access or recover an account</summary><p>Withdraw access before recovery. Verify the authorised contact independently, block the old identity and revoke its credentials before reissuing. Email alone is insufficient.</p>' +
      form('withdraw', 'Withdraw access for everyone', confirm + '<p>Ends access for all contacts and removes published updates and pending invitations.</p>') + '</details>' : ''}
    <details><summary>Recent access activity</summary><ul>${history || '<li>No activity recorded.</li>'}</ul></details>
    </section>`;
}
