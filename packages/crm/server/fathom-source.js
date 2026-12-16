import { createHmac, timingSafeEqual } from 'node:crypto';

// Match a recording only through an independently approved reference.
// The provider's invitee name alone cannot establish a CRM identity.
export function normaliseRecording(payload, bindings) {
  const id = payload?.recording_id;
  const start = Date.parse(payload?.scheduled_start_time);
  const guests = payload?.calendar_invitees;
  const transcript = payload?.transcript;

  if (!Number.isSafeInteger(id) || id < 1 || !Number.isFinite(start) ||
      !Array.isArray(guests) || !Array.isArray(transcript) || !transcript.length || transcript.length > 5000) {
    return null;
  }

  const matches = bindings.filter((item) => item.recording === id && item.start === start && item.ref &&
    item.contact && guests.filter((guest) => guest?.email === item.contact &&
      guest.matched_speaker_display_name === item.guest).length === 1);

  if (matches.length !== 1) {
    return null;
  }

  const { ref, contact, guest } = matches[0];
  const lines = [];

  for (const entry of transcript) {
    if (entry?.speaker?.matched_calendar_invitee_email !== contact || entry.speaker.display_name !== guest) {
      continue;
    }

    if (typeof entry.timestamp !== 'string' || !/^\d\d:[0-5]\d:[0-5]\d$/.test(entry.timestamp) ||
        typeof entry.text !== 'string' || !entry.text.trim() || entry.text.length > 2000) {
      return null;
    }

    lines.push({ time: entry.timestamp.replace(/^00:/, ''), speaker: guest, text: entry.text });
  }

  return lines.length ? { ref, contact, start, guest, lines } : null;
}

// No HTTP route is installed. Callers must supply raw bytes before JSON parsing.
export function verifyReceipt(raw, headers, secret, now = Date.now()) {
  const id = headers.get('webhook-id');
  const stamp = headers.get('webhook-timestamp');
  const signatures = headers.get('webhook-signature');

  if (!Buffer.isBuffer(raw) || !raw.length || raw.length > 2000000 ||
      !/^[a-zA-Z0-9_-]{1,160}$/.test(id ?? '') || !/^\d{10}$/.test(stamp ?? '') ||
      !Number.isFinite(now) || Math.abs(Math.floor(now / 1000) - Number(stamp)) > 300 ||
      !signatures || signatures.length > 1024 || !/^whsec_[A-Za-z0-9+/]{32,128}={0,2}$/.test(secret ?? '')) {
    return null;
  }

  const key = Buffer.from(secret.slice(6), 'base64');
  const expected = createHmac('sha256', key).update(id + '.' + stamp + '.').update(raw).digest();
  const verified = signatures.split(' ').some((item) => {
    if (!/^v1,[a-zA-Z0-9+/]{43}=$/.test(item)) {
      return false;
    }

    return timingSafeEqual(expected, Buffer.from(item.slice(3), 'base64'));
  });

  if (!verified) {
    return null;
  }

  try {
    const recording = JSON.parse(raw.toString('utf8'))?.recording_id;
    return Number.isSafeInteger(recording) && recording > 0 ? { id, recording } : null;
  } catch {
    return null;
  }
}

export async function queueReceipt(collection, raw, headers, secret, now) {
  const receipt = verifyReceipt(raw, headers, secret, now);

  if (!receipt) {
    return 'Rejected';
  }

  try {
    await collection.insertOne({
      _id: receipt.id, recording: receipt.recording, status: 'pending review',
    }, { writeConcern: { w: 'majority' } });
    return 'Queued';
  } catch (error) {
    if (error.code === 11000) {
      return 'Duplicate';
    }

    throw error;
  }
}
