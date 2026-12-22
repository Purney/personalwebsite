import { nativeBooking } from '@/lib/booking';
import { after } from 'next/server';
import { flushOutbox, syncEnabled } from '@/lib/scheduling/crm-outbox';
import { calendar } from '@/lib/scheduling/google';
import {
  BookingError, configured, digest, preparationAccess, readGuest, requireBooking, verifyHuman, verifyToken,
} from '@/lib/scheduling/security';
import { checkActive, database, lookup, reserve, reserved, throttle } from '@/lib/scheduling/store';
import { availableTimes } from '@/lib/scheduling/times';
import { processCall } from '@/lib/scheduling/worker';
import { sendPreparation } from '@/lib/scheduling/preparation';
import { isOwnerBooking } from '@/lib/scheduling/owner-request';

export const maxDuration = 60;

function scheduleTransfer(db, id) {
  if (syncEnabled()) {
    after(async () => {
      try {
        await flushOutbox(db, fetch, id);
      } catch {
        console.error('Booking transfer deferred to scheduled worker');
      }
    });
  }
}

function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

async function readBody(request) {
  requireBooking(request.headers.get('content-type')?.split(';')[0].trim() === 'application/json', 415);
  requireBooking(request.body && Number(request.headers.get('content-length')) <= 16384, 413);

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let length = 0;
  let text = '';

  while (true) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    length += value.length;
    requireBooking(length <= 16384, 413);
    text += decoder.decode(value, { stream: true });
  }

  try {
    return JSON.parse(text + decoder.decode());
  } catch {
    throw new BookingError(400, 'Invalid request.');
  }
}

async function execute(request) {
  const body = await readBody(request);
  const action = body?.action;
  requireBooking(['slots', 'create', 'inspect', 'move', 'cancel', 'prepare', 'owner-questions', 'questions'].includes(action));

  if (process.env.NODE_ENV === 'development' && process.env.BOOKING_SANDBOX === 'true' && !process.env.VERCEL) {
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(new URL(request.url).hostname);
    requireBooking(local && nativeBooking, 403, 'The booking sandbox requires localhost and native booking.');

    const { simulateBooking } = await import('@/lib/scheduling/sandbox');

    const calendarPreview = process.env.BOOKING_SANDBOX_CALENDAR === 'true';
    const checkTimes = ['slots', 'move', 'create'].includes(action);
    const busy = calendarPreview && checkTimes ? await (await calendar()).busy() : [];

    return json({ ...simulateBooking(body, busy), sandbox: true, calendarPreview });
  }

  requireBooking(configured() && (nativeBooking || !['slots', 'create'].includes(action)), 503, 'Online scheduling is unavailable. Please contact William.');

  const db = await database();
  const ip = request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',')[0] || 'unknown';
  await throttle(db, 'all:' + ip, 90);

  const owner = isOwnerBooking(request.headers, body);

  if (action === 'owner-questions') {
    requireBooking(owner && /^[a-f0-9]{32}$/.test(body.id), 403);
    const call = await lookup(db, body.id);
    checkActive(call, body.revision);
    requireBooking(call.questions === 'owner' && !call.preparationSent, 409);
    return json(preparationAccess(call, true));
  }

  if (action === 'prepare' || action === 'questions') {
    const manual = body.manual === true;
    const access = verifyToken(body.token, manual ? 'owner-prepare' : 'prepare');

    if (action === 'questions') {
      const call = await lookup(db, access.id);
      checkActive(call, access.revision);
      requireBooking(!call.preparationSent, 409, 'These questions have already been completed.');
      return json({ kind: call.kind, start: Number(call.starts_at), preparationToken: body.token });
    }

    await throttle(db, 'prepare:' + access.id, 8);
    await sendPreparation(db, access.id, access.revision, body.answers, manual);
    scheduleTransfer(db, access.id);

    return json({ status: 'sent' });
  }

  if (action === 'slots') {
    const google = await calendar();

    return json({ slots: availableTimes(Date.now(), await google.busy(), await reserved(db)) });
  }

  let id;
  let guest;
  let revision;

  if (action === 'create') {
    guest = readGuest(body);
    requireBooking(!body.website && Number.isSafeInteger(body.start));
    await throttle(db, 'create:' + ip, 10);

    if (owner) {
      requireBooking(['owner', 'client', 'skip'].includes(body.questions) &&
        typeof body.quiet === 'boolean' && !(body.quiet && body.questions === 'client'));
    } else {
      requireBooking(body.questions === undefined && body.quiet === undefined, 403);
      await verifyHuman(body.captcha);
    }

    await throttle(db, 'guest:' + guest.email, 5);
    id = digest('request:' + body.requestId).slice(0, 32);
  } else {
    ({ id, revision } = verifyToken(body.token));
    const current = await lookup(db, id);
    checkActive(current, revision);

    if (action === 'inspect') {
      return json({ kind: current.kind, start: Number(current.starts_at), ...preparationAccess(current) });
    }

    if (action === 'move' && !body.start) {
      const google = await calendar();

      return json({
        slots: availableTimes(Date.now(), await google.busy(), await reserved(db), Number(current.starts_at)),
      });
    }
  }

  const google = await calendar();
  await reserve(db, {
    action, id, guest, revision, kind: body.kind, start: body.start,
    ...(owner ? { quiet: body.quiet, questions: body.questions } : {}),
  });
  const result = await processCall(db, google, id);
  scheduleTransfer(db, id);

  if (result.state === 'failed' || (action === 'move' && result.state === 'confirmed' && Number(result.starts_at) !== body.start)) {
    throw new BookingError(409, 'That time is no longer available. Please choose another.');
  }

  if (result.state === 'cancelled' && action === 'cancel') {
    return json({ status: 'cancelled' });
  }

  if (result.state === 'confirmed' && action !== 'cancel') {
    return json({ status: 'confirmed', start: Number(result.starts_at),
      ...preparationAccess(result, owner && result.questions === 'owner') });
  }

  return json({ status: 'pending' }, 202);
}

export async function POST(request) {
  try {
    return await execute(request);
  } catch (error) {
    if (error instanceof BookingError) {
      return json({ message: error.message }, error.status);
    }

    return json({ message: 'Scheduling is temporarily unavailable. Check your inbox before retrying or contact William.' }, 503);
  }
}
