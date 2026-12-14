import { randomUUID } from 'node:crypto';
import { readGuest, requireBooking } from './security';
import { availableTimes } from './times';
import { preparationLines } from './preparation';

// Only retain the appointment type and time. Never persist guest details.
const calls = new Map();

export function simulateBooking(body, busy = []) {
  const now = Date.now();

  for (const [token, call] of calls) {
    if (call.start <= now) {
      calls.delete(token);
    }
  }

  const { action, kind, start, token } = body;
  const current = calls.get(token);

  if (action === 'create') {
    readGuest(body);
    requireBooking(!body.website);
  } else if (action !== 'slots') {
    requireBooking(current, 403, 'This test booking expired. Create a new local booking.');
  }

  if (action === 'inspect') {
    return { kind: current.kind, start: current.start, preparationToken: current.preparationToken };
  }

  if (action === 'prepare') {
    requireBooking(current.kind === 'detail' && current.preparationToken, 409);
    preparationLines(body.answers);
    current.preparationToken = undefined;

    return { status: 'sent' };
  }

  if (action === 'cancel') {
    calls.delete(token);

    return { status: 'cancelled' };
  }

  const reserved = Array.from(calls.values(), (call) => call.start);
  const slots = availableTimes(now, busy, reserved, action === 'move' ? current.start : null);

  if (action === 'slots' || (action === 'move' && !start)) {
    return { slots };
  }

  requireBooking(slots.includes(start), 409, 'Please choose another available time.');

  if (action === 'move') {
    calls.delete(token);
  }

  const nextToken = randomUUID();
  const nextKind = action === 'move' ? current.kind : kind;
  const eligible = nextKind === 'detail' && (action === 'create' || current.preparationToken);
  const preparationToken = eligible ? nextToken : undefined;
  calls.set(nextToken, { kind: nextKind, start, preparationToken });

  return { status: 'confirmed', start, testToken: nextToken, preparationToken };
}
