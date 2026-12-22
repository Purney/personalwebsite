import config from '@/config';
import { guestEmail } from './guest-email';
import { sendEmail } from '@/lib/mailgun';
import { owner } from './google';
import { claim, lookup, retry, save } from './store';
import { day, duration, hour } from './times';

export function nextMessage(call, now) {
  if (call.quiet) {
    return null;
  }

  const start = Number(call.starts_at);

  if (call.state === 'cancelled') {
    return call.sent.includes('cancel') ? null : { name: 'cancel', at: now };
  }

  if (call.state !== 'confirmed' || start <= now) {
    return null;
  }

  if (!call.sent.includes('confirm')) {
    return { name: 'confirm', at: now };
  }

  if (!call.sent.includes('day') && start - now > hour) {
    return { name: 'day', at: start - day };
  }

  if (!call.sent.includes('hour')) {
    return { name: 'hour', at: start - hour };
  }

  return null;
}

async function notify(call, message) {
  const { subject, text, html } = guestEmail(call, message);

  await sendEmail(call.guest.email, subject, text, html, owner, config.mailgun.fromBookings);
}

function stop(call, state) {
  call.state = state;
  call.previous_start = null;
  call.sent = [];
}

async function synchronise(call, google) {
  const start = Number(call.starts_at);
  let event = await google.get(call.id);

  if (event?.status === 'cancelled' || (!event && call.state !== 'creating')) {
    if (call.state === 'cancelling') {
      stop(call, 'cancelled');
    } else {
      call.state = 'review';
    }

    return;
  }

  if (event && (event.extendedProperties?.private?.websiteCall !== call.id ||
    (call.quiet ? event.attendees?.length : !event.attendees?.some((guest) => guest.email?.toLowerCase() === call.guest.email)))) {
    call.state = 'review';
    return;
  }

  const actual = Date.parse(event?.start?.dateTime);

  if (event && (Date.parse(event.end?.dateTime) !== actual + duration ||
    (actual !== start && actual !== Number(call.previous_start)))) {
    call.state = 'review';
    return;
  }

  if (call.state === 'cancelling') {
    await google.cancel(event, call.quiet);
    stop(call, 'cancelled');
    return;
  }

  if (!event || actual !== start) {
    if (start <= Date.now() || (await google.busy(start, start + duration)).length) {
      if (call.state === 'moving') {
        call.starts_at = call.previous_start;
        call.previous_start = null;
        call.state = 'confirmed';
      } else {
        call.state = 'failed';
      }

      return;
    }

    event = await google.write(call, event);

    if (!event.hangoutLink && event.conferenceData?.createRequest?.status?.statusCode === 'pending') {
      // Google can allocate Meet asynchronously. Re-read by ID without creating another invitation.
      await new Promise((resolve) => setTimeout(resolve, 1200));
      event = await google.get(call.id);

      if (!event || event.status === 'cancelled' || Date.parse(event.start?.dateTime) !== start) {
        throw new Error('Calendar update pending');
      }
    }
  }

  if (event.conferenceData?.createRequest?.status?.statusCode === 'failure') {
    call.state = 'review';
    return;
  }

  if (!/^https:\/\/meet\.google\.com\/[a-z0-9-]+$/i.test(event.hangoutLink || '')) {
    throw new Error('Conference creation pending');
  }

  call.meet = event.hangoutLink;

  if (call.state === 'creating' || call.state === 'moving') {
    if (call.state === 'moving') {
      call.revision += 1;
    }

    stop(call, 'confirmed');

    if (start - Date.now() <= day) {
      call.sent.push('day');
    }

    if (start - Date.now() <= hour) {
      call.sent.push('hour');
    }
  }
}

export async function processCall(db, google, id, deliver = notify) {
  const call = await claim(db, id);

  if (!call) {
    return lookup(db, id);
  }

  try {
    if (call.state !== 'cancelled') {
      await synchronise(call, google);
    }

    if (call.state === 'review') {
      console.error('Calendar change needs review', id);
    }

    const message = nextMessage(call, Date.now());

    if (message && message.at <= Date.now()) {
      // Persist calendar success before attempting mail. A later retry must not recreate it.
      await save(db, call, new Date(), false);
      await deliver(call, message.name);
      call.sent.push(message.name);
    }

    const next = nextMessage(call, Date.now());

    return await save(db, call, next ? new Date(next.at) : null);
  } catch {
    console.error('Booking job needs retry', id, call.attempts);

    if (call.attempts >= 12) {
      console.error('Booking job needs operator review', id);
    }

    await retry(db, call);

    return lookup(db, id);
  }
}
