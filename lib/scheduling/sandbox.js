import { randomUUID } from 'node:crypto';
import { readGuest, requireBooking } from './security';
import { availableTimes } from './times';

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
    return current;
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
  calls.set(nextToken, { kind: action === 'move' ? current.kind : kind, start });

  return { status: 'confirmed', start, testToken: nextToken };
}
