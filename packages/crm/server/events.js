import { createHmac, timingSafeEqual } from 'node:crypto';
import { readEvent, recordEvent } from './records.js';

function status(code) {
  return new Response(null, { status: code, headers: { 'Cache-Control': 'no-store' } });
}

export const syntheticBooking = Object.freeze({
  id: '0'.repeat(32), type: 'confirmed', revision: 1, kind: 'detail',
  name: 'Synthetic test', company: 'Example', email: 'test@example.invalid', start: 1800000000000,
});

export async function receiveEvent(request, connect, secret, dryRun = false) {
  if (!secret || secret.length < 32) {
    return status(503);
  }

  const timestamp = request.headers.get('x-crm-time');
  const signature = request.headers.get('x-crm-signature');

  if (request.method !== 'POST' || !/^\d{13}$/.test(timestamp) ||
      Math.abs(Number(timestamp) - Date.now()) > 300000 || !/^[0-9a-f]{64}$/.test(signature)) {
    return status(401);
  }

  if (request.headers.get('content-type') !== 'application/json' || !request.body) {
    return status(400);
  }

  const reader = request.body.getReader();
  let body = Buffer.alloc(0);

  try {
    while (true) {
      const { value, done } = await reader.read();

      if (done) {
        break;
      }

      if (body.length + value.length > 4096) {
        await reader.cancel();
        return status(413);
      }

      body = Buffer.concat([body, value]);
    }

    const expected = createHmac('sha256', secret).update(timestamp + '.').update(body).digest();

    if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) {
      return status(401);
    }

    if (dryRun && body.toString('utf8') !== JSON.stringify(syntheticBooking)) {
      return status(400);
    }

    const event = readEvent(JSON.parse(body.toString('utf8')));

    if (!event) {
      return status(400);
    }

    const result = await recordEvent(await connect(), event, dryRun);

    if (dryRun && result !== 'rolled-back') {
      return status(409);
    }

    return status(204);
  } catch (error) {
    return status(error instanceof SyntaxError ? 400 : 503);
  }
}
