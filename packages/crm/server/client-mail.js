import { activationUrl, invitationHtml, reminderHtml } from './portal-email.js';
import { available, clientMode, issueCode } from './client-area.js';
import { invitationDigest } from './invitations.js';
import { sendAlert } from './mail.js';
import { liveConfigured, liveReport } from './stripe-live.js';
import { paidProject } from './workspace-sync.js';

const home = 'https://www.william-purnell.com/portal';

export function invitationText(code, reader, recovery = false) {
  return [
    'Welcome to your William Purnell client portal',
    reader ? 'You can follow published updates for your project.' :
      'Your workspace is ready. Start with your onboarding checklist so we can prepare your project together.',
    'Open this private link within 24 hours. Do not forward this email.',
    activationUrl(code, recovery),
    recovery ? 'Request an email verification code before replacing your sign-in details.' :
      'Create a passkey or choose a password and authenticator app. Your project will open automatically.',
    'If the link does not work, open ' + home + '#activate and enter your email address and this invitation code:\n\n' + code,
    'Questions? Contact hello@william-purnell.com.\n\nWilliam Purnell',
  ].join('\n\n');
}

export { invitationHtml };

export function welcomeEmail(email, code, reader = false, send = sendAlert, recovery = false) {
  const subject = recovery ? 'Recover your account | William Purnell' : 'Welcome to your project | William Purnell';
  return send(email, subject, invitationText(code, reader, recovery), invitationHtml(code, reader, recovery));
}

export async function sendInvitation(db, actor, id, fields, send = sendAlert) {
  if (fields.get('delivery') !== 'email') {
    throw new Error('Email approval required');
  }

  const { email, code } = await issueCode(db, actor, id, fields);
  const query = { _id: id, 'project.invitation.digest': invitationDigest(code) };
  const rows = db.collection('opportunities');

  if (!await rows.findOne(query, { projection: { _id: 1 } })) {
    return false;
  }

  let delivery = 'review';

  try {
    await welcomeEmail(email, code, fields.has('reader'), send, fields.has('recovery'));
    delivery = 'accepted';
  } catch {
    // Ambiguous provider results require review. Do not retry automatically.
  }

  const result = await rows.updateOne(query, { $set: { 'project.invitation.delivery': delivery } });
  return delivery === 'accepted' && result.matchedCount === 1;
}

export async function remindInvitations(db, send = sendAlert, now = Date.now()) {
  if (!clientMode() || !liveConfigured() || process.env.PORTAL_MAIL !== 'enabled' || !process.env.CRM_MAILGUN_KEY) {
    return;
  }

  const rows = db.collection('opportunities');
  const filter = {
    'project.invitation.delivery': 'accepted', 'project.invitation.reminder': true,
    'project.invitation.issued': { $lte: now - 12 * 3600000 },
    'project.invitation.expires': { $gt: now + 3600000 },
  };
  let report;

  for await (const row of rows.find(filter).limit(20)) {
    const invite = row.project.invitation;
    report ??= await liveReport(db);

    if (!available(row, now) || row.project.end || invite.hash !== row.project.hash || !paidProject(row, report)) {
      continue;
    }

    const contact = await db.collection('contacts').findOne({ _id: row.contactId });

    if (!contact?.email || contact.email !== (row.project.member?.email || invite.email)) {
      continue;
    }

    const query = { _id: row._id, 'project.invitation.digest': invite.digest };
    const claim = await rows.updateOne({ ...filter, ...query, 'project.revision': row.project.revision }, {
      $set: { 'project.invitation.reminder': false, 'project.invitation.followUp': 'review' },
      $inc: { 'project.revision': 1 },
    });

    if (!claim.modifiedCount) {
      continue;
    }

    await send(invite.email, 'Your portal invitation expires soon | William Purnell',
      'Your private invitation expires at ' + new Date(invite.expires).toUTCString() +
      '. Open the activation link in your original welcome email. For help, contact hello@william-purnell.com.',
      reminderHtml(invite.expires));
    await rows.updateOne(query, { $set: { 'project.invitation.followUp': 'accepted' } });
  }
}
