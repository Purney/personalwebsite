import { available, clientMode, issueCode } from './client-area.js';
import { invitationDigest } from './invitations.js';
import { sendAlert } from './mail.js';
import { liveConfigured, liveReport } from './stripe-live.js';
import { paidProject } from './workspace-sync.js';

const home = 'https://www.william-purnell.com/portal';

export function invitationText(code, reader) {
  return [
    'Welcome to your William Purnell client portal',
    reader ? 'You can follow published updates for your project.' :
      'Your workspace is ready. Start with your onboarding checklist so we can prepare your project together.',
    '1. Open ' + home + '#activate and enter the email address that received this invitation.',
    '2. Paste this private one-time code within 24 hours.\n\n' + code,
    '3. Check your inbox for an eight-digit verification code. Create a passkey or choose a password and authenticator app. Then sign in with your new details.',
    'Please keep this code private. I will never ask for your password or verification codes.',
    'Questions? Contact hello@william-purnell.com.\n\nWilliam Purnell',
  ].join('\n\n');
}

export function invitationHtml(code, reader) {
  if (!/^[A-Za-z0-9_-]{22}$/.test(code)) {
    throw new Error('Invalid invitation');
  }

  return `<div style="background:#eef2f7;padding:24px 12px;font:16px/1.6 Arial,sans-serif;color:#142239">
    <div style="max-width:540px;margin:auto;background:white;border-radius:12px;overflow:hidden">
    <div style="background:#101b2e;padding:22px 28px;color:#ffc83d;font-weight:bold">William Purnell</div>
    <div style="padding:8px 28px 24px"><h1 style="font-size:25px">Welcome to your project</h1>
    <p>${reader ? 'Use your client portal to follow published project updates.' :
      'Your workspace is ready. Start with your checklist, then follow progress and review demos in one place.'}</p>
    <p>Open the portal and enter the email address that received this invitation. Paste your private invitation code below.</p>
    <p style="background:#f0f4fa;padding:14px;font:16px monospace;text-align:center;overflow-wrap:anywhere">${code}</p>
    <a href="${home}#activate" style="display:inline-block;padding:12px 20px;border-radius:7px;background:#ffc83d;color:#101b2e;font-weight:bold;text-decoration:none">Activate your invitation →</a>
    <p>We’ll email you an eight-digit verification code. Then choose a passkey or a password with an authenticator app.</p>
    <p style="font-size:14px;color:#485a70">Your invitation works once and expires in 24 hours. Keep both codes private. If you need help, reply to this email.</p>
    <p>William Purnell</p></div></div></div>`;
}

export function welcomeEmail(email, code, reader = false, send = sendAlert) {
  return send(email, 'Welcome to your project | William Purnell', invitationText(code, reader), invitationHtml(code, reader));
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
    await welcomeEmail(email, code, fields.has('reader'), send);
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
      '. Use the code from your original email at ' + home + '. For help, contact hello@william-purnell.com.');
    await rows.updateOne(query, { $set: { 'project.invitation.followUp': 'accepted' } });
  }
}
