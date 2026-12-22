import config from '@/config';
import { appointments, bookingUrlFor } from '@/lib/booking';
import { preparationCopy } from '@/lib/workflow-questions';
import { escapeHtml } from '@/lib/email-html';
import { manageToken, preparationAccess } from './security';
import { displayTime, duration, minute } from './times';

const services = {
  detail: {
    name: 'drawing search demo',
    headline: 'Let’s find a detail you remember.',
    intro: 'Imagine remembering the roof detail you need, but having no idea which project it came from. I’ll show you how a few familiar words can lead back to a drawing, its source file and its revision.',
    outcome: 'We’ll compare that search with how your practice works today and decide what would be worth testing on your archive.',
    prompt: 'Think of one detail that took longer to find than it should have. What did you remember about it, and where did you eventually find it?',
    short: 'We’ll start with a drawing you remember and explore how you could find it again. No files or screen sharing needed.',
  },
  audit: {
    name: 'architecture practice consultation',
    headline: 'Which task keeps slowing the practice down?',
    intro: 'I’m looking forward to hearing how your team works. We’ll follow one recurring task, such as issuing a drawing set, from the first request to the final handover.',
    outcome: 'Together we’ll identify where time is lost, which checks need a person and whether an automation audit would be useful.',
    prompt: 'Think of a recent handover where someone had to chase information or enter it twice. Where did the work get held up?',
    short: 'We’ll start with one task you’d like to make easier for your practice. A recent example is plenty.',
  },
  general: {
    name: 'automation discovery call',
    headline: 'What would you like to take off your plate?',
    intro: 'I’m looking forward to hearing about the work that keeps taking up your week. We’ll pick one repetitive task and walk through how it gets done today.',
    outcome: 'We’ll work out which steps could be automated, where you’ll want to stay in control and what a small first test could look like.',
    prompt: 'Think of the last time you copied information between tools or chased a routine update. How often does it happen, and what would you do with that time back?',
    short: 'Bring one repetitive task you’d love to spend less time on. We’ll start there.',
  },
};

function copyFor(call, message) {
  const service = services[call.kind];
  const moved = call.revision > 1;

  if (message === 'cancel') {
    return {
      subject: 'Cancelled · Your ' + service.name,
      status: 'Cancelled',
      headline: 'Your call has been cancelled.',
      intro: 'I’ve released the time below and stopped the reminders for this booking. If you’d like to pick this up another day, you’re welcome to choose a new time.',
      signoff: 'All the best,',
    };
  }

  if (message === 'hour') {
    return {
      subject: 'Starting soon · Join your ' + service.name,
      status: 'Starting soon',
      headline: 'See you shortly.',
      intro: service.short,
      signoff: 'See you on Google Meet,',
    };
  }

  if (message === 'day') {
    return {
      subject: 'A quick thought before your ' + service.name,
      status: 'Call reminder',
      headline: 'One example is all we need.',
      intro: service.prompt,
      outcome: 'We can talk it through together. There’s no need to prepare slides or send any documents.',
      signoff: 'Looking forward to our conversation,',
    };
  }

  return {
    subject: (moved ? 'New time confirmed · Your ' : 'You’re booked · Your ') + service.name,
    status: moved ? 'Rescheduled' : 'Booking confirmed',
    headline: moved ? 'Your new time is confirmed.' : service.headline,
    intro: moved ? 'Thanks for letting me know. We’ll meet at the new time below. ' + service.short : service.intro,
    outcome: service.outcome,
    signoff: 'Looking forward to meeting you,',
  };
}

function preparationNote(call, message) {
  if ((call.questions && call.questions !== 'client') || !['confirm', 'day'].includes(message)) {
    return '';
  }

  if (call.kind !== 'detail') {
    return call.preparationSent
      ? preparationCopy[call.kind].thanks
      : preparationCopy[call.kind].intro + ' Please leave out client names and confidential information.';
  }

  if (call.preparationSent) {
    return 'Thanks for sharing how your practice organises drawings. I’ll use your answers to tailor the demo. You’re all set.';
  }

  return 'Want to see an example that looks like your archive? Show me how you name a folder or a drawing. Even one example helps me personalise the demo and check whether I can help. Use fictional labels only.';
}

export function guestEmail(call, message) {
  const copy = copyFor(call, message);
  const cancelled = message === 'cancel';
  const soon = message === 'hour';
  const prep = preparationNote(call, message);
  const personalise = prep && !call.preparationSent;
  const preparationAction = preparationCopy[call.kind].action;
  const greeting = 'Hi ' + call.guest.name.trim().split(/\s+/)[0] + ',';
  const when = displayTime(call.starts_at, call.guest.zone) + ' (' + call.guest.zone + ')';
  const title = appointments[call.kind].title;
  const length = duration / minute + ' minutes · Google Meet';
  const form = personalise && call.questions === 'client'
    ? (process.env.BOOKING_SITE_URL || config.siteUrl) + '/manage#questions=' + preparationAccess(call).preparationToken
    : '';
  const manage = cancelled ? '' : (process.env.BOOKING_SITE_URL || config.siteUrl) + '/manage#' + manageToken(call);
  const action = cancelled ? 'Choose a new time' : 'Join Google Meet';
  const link = cancelled ? bookingUrlFor(call.kind) : call.meet;
  const help = cancelled ? 'You can reply to this email if you have any questions.' : 'Need anything before we meet? Just reply to this email.';
  const privateNote = 'This link is private to you. Please don’t forward it.';

  if (!cancelled && !/^https:\/\/meet\.google\.com\/[a-z0-9-]+$/i.test(link)) {
    throw new Error('A valid meeting link is required.');
  }

  const text = [
    copy.headline, greeting, !soon && copy.intro, title, when, !cancelled && length,
    action + ': ' + link, soon && copy.intro, copy.outcome, prep,
    personalise && preparationAction + ' (optional): ' + (form || manage),
    help, copy.signoff + '\nWilliam Purnell',
    manage && 'Reschedule or cancel: ' + manage + '\n' + privateNote,
  ].filter(Boolean).join('\n\n');

  const safeManage = escapeHtml(manage);
  const paragraph = 'margin:0 0 16px;font-size:16px;line-height:25px;color:#253950';
  const linkStyle = 'color:#006475;font-weight:bold;text-decoration:underline';
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(copy.subject)}</title></head>
<body style="margin:0;background:#edf2f6;font-family:Arial,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden">${escapeHtml(when)} · ${escapeHtml(title)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#edf2f6">
    <tr><td align="center" style="padding:20px 8px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;text-align:left">
        <tr><td style="background:#0b1b31;border-top:4px solid #37d5e7;padding:24px;color:#ffffff">
          <div style="font-size:17px;font-weight:bold">William Purnell</div>
          <div style="margin-top:28px;color:#ffcc75;text-transform:uppercase;font-size:12px;letter-spacing:2px;font-weight:bold">${copy.status}</div>
          <h1 style="margin:9px 0 0;font-size:28px;line-height:34px">${escapeHtml(copy.headline)}</h1>
        </td></tr>
        <tr><td style="padding:24px">
          <p style="${paragraph}">${escapeHtml(greeting)}</p>
          ${soon ? '' : '<p style="' + paragraph + '">' + escapeHtml(copy.intro) + '</p>'}
          <div style="margin:0 0 20px;padding:16px;background:#edf7fa;border-left:3px solid #00869c;color:#10253c;line-height:24px">
            <strong>${escapeHtml(title)}</strong><br>
            ${escapeHtml(when)}${cancelled ? '' : '<br>' + length}
          </div>
          <p style="margin:0 0 24px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#36d5e7;color:#06172b;font-weight:bold;text-decoration:none;border:14px solid #36d5e7;padding:0 5px">${action} &rarr;</a></p>
          ${[soon && copy.intro, copy.outcome, prep, help].filter(Boolean).map((line) => (
            '<p style="' + paragraph + '">' + escapeHtml(line) + '</p>'
            + (personalise && line === prep ? '<p style="' + paragraph + '"><a style="' + linkStyle + '" href="' + escapeHtml(form || manage) + '">' + preparationAction + '</a> (optional)</p>' : '')
          )).join('')}
          <p style="margin:0;color:#10253c;line-height:25px">${copy.signoff}<br><strong>William Purnell</strong></p>
        </td></tr>
        ${manage ? '<tr><td style="border-top:1px solid #d8e2ea;padding:20px 24px;color:#486079;font-size:14px;line-height:22px"><a style="' + linkStyle + '" href="' + safeManage + '">Reschedule or cancel</a><br>' + privateNote + '</td></tr>' : ''}
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  return { subject: copy.subject, text, html };
}
