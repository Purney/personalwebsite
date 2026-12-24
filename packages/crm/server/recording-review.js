import { protect } from './private-fields.js';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { normaliseRecording } from './fathom-source.js';

const owner = 'hello@william-purnell.com';

export const topics = {
  problem: 'Current problem and impact',
  scope: 'Scope and inputs to collect',
  buying: 'Budget and decision process',
  next: 'Timing and next steps',
};

const cues = {
  problem: /\b(problem|struggle|hours?|waste|manual|slow|difficult|search|finding)\b/i,
  scope: /\b(require|need|issue sheets?|drawings?|files?|integrat\w*|workflow|scope)\b/i,
  buying: /\b(budget|cost|price|approve|partner|director|sign off|decision|pay)\b|£/i,
  next: /\b(deadline|week|month|send|demo|next|follow up|proposal|quote)\b/i,
};

export async function boundedBytes(stream, limit) {
  const chunks = [];
  let size = 0;

  for await (const chunk of stream) {
    size += chunk.length;

    if (size > limit) {
      throw new Error('Size limit exceeded');
    }

    chunks.push(chunk);
  }

  return Buffer.concat(chunks);
}

export async function boundedText(stream, limit) {
  return (await boundedBytes(stream, limit)).toString('utf8');
}

async function read(path, key) {
  const response = await fetch('https://api.fathom.ai/external/v1/' + path, {
    headers: { 'X-Api-Key': key }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    throw new Error('Provider unavailable');
  }

  return JSON.parse(await boundedText(response.body, 4000000));
}

export function recordingLock(recording) {
  return { _id: createHash('sha256').update('fathom:' + recording).digest('hex') };
}

export function eligible(row) {
  return row?.status === 'confirmed' && row.start instanceof Date && +row.start <= Date.now() &&
    !row.review && !row.salesHold && row.sales?.attendance === 'attended' && !row.discovery &&
    !['unsuccessful', 'client'].includes(row.outcome);
}

export async function matchRecording(row, person, key) {
  const query = new URLSearchParams({
    'recorded_by[]': owner,
    created_after: new Date(+row.start - 3600000).toISOString(),
    created_before: new Date(+row.start + 86400000).toISOString(),
    include_transcript: 'false', include_summary: 'false', include_action_items: 'false',
    include_highlights: 'false', include_crm_matches: 'false',
  });
  const matches = [];

  for (let page = 0; page < 3; page++) {
    const result = await read('meetings?' + query, key);

    for (const item of result.items) {
      if (item?.recorded_by?.email === owner && Date.parse(item.scheduled_start_time) === +row.start) {
        matches.push(item);
      }
    }

    if (!result.next_cursor) {
      break;
    }

    if (page === 2 || typeof result.next_cursor !== 'string' || result.next_cursor.length > 1024) {
      return null;
    }

    query.set('cursor', result.next_cursor);
  }

  const [item] = matches;
  const id = item?.recording_id;

  if (matches.length !== 1 || !Number.isSafeInteger(id) || id < 1 || !Array.isArray(item.calendar_invitees)) {
    return null;
  }

  const guests = item.calendar_invitees.filter((x) => x?.email?.toLowerCase() === person.email.toLowerCase());
  const guest = guests[0]?.matched_speaker_display_name;

  if (guests.length !== 1 || !guest?.trim() || guest.length > 200 ||
      item.calendar_invitees.filter((x) => x?.matched_speaker_display_name === guest).length !== 1) {
    return null;
  }

  return { recording: id, guest, contact: guests[0].email, start: +row.start, ref: row._id };
}

export async function excerpts(match, key) {
  const { transcript } = await read('recordings/' + match.recording + '/transcript', key);
  const result = normaliseRecording({
    recording_id: match.recording, scheduled_start_time: new Date(match.start).toISOString(),
    calendar_invitees: [{ email: match.contact, matched_speaker_display_name: match.guest }], transcript,
  }, [match]);

  if (!result) {
    return null;
  }

  return Object.fromEntries(Object.entries(cues).map(([name, pattern]) => [
    name, result.lines.filter((line) => pattern.test(line.text)).slice(0, 3)
      .map((line) => '[' + line.time + '] ' + line.text.slice(0, 360)),
  ]));
}

function signature(key, actor, row, purpose, data, expiry) {
  return createHmac('sha256', key).update(JSON.stringify([
    'crm-discovery-v1', actor, row._id, row.contactId, row.start, row.order, row.salesVersion,
    row.retentionVersion, row.recordingVersion, purpose, data, expiry,
  ])).digest('hex');
}

export function ticket(key, actor, row, purpose, data) {
  const expiry = Date.now() + 15 * 60000;
  return expiry + '.' + signature(key, actor, row, purpose, data, expiry);
}

export function verified(value, ...args) {
  if (!/^\d{13}\.[a-f0-9]{64}$/.test(value)) {
    return false;
  }

  const [expiry, digest] = value.split('.');
  return Number(expiry) > Date.now() &&
    timingSafeEqual(Buffer.from(digest), Buffer.from(signature(...args, Number(expiry))));
}

// Consume each approval once. A failed provider read requires fresh permission.
export async function transition(db, row, actor, recording, notes = null) {
  return db.client.withSession((session) => session.withTransaction(async () => {
    const locks = db.collection('match_locks');
    const lock = recordingLock(recording);

    if (await locks.findOne(lock, { session })) {
      return false;
    }

    const filter = {
      _id: row._id, contactId: row.contactId, start: row.start, status: 'confirmed', order: row.order,
      'sales.attendance': 'attended', salesHold: null, review: { $ne: true }, discovery: { $exists: false },
      outcome: { $nin: ['client', 'unsuccessful'] }, salesVersion: row.salesVersion,
      retentionVersion: row.retentionVersion ?? null, recordingVersion: row.recordingVersion ?? null,
    };
    const at = new Date();
    const update = { $inc: { recordingVersion: 1 } };

    if (notes) {
      update.$set = { discovery: { recording, at, notes: protect(db, row._id, ['discovery', recording], notes) } };
    }

    const result = await db.collection('opportunities').updateOne(filter, update, { session });

    if (!result.matchedCount) {
      return false;
    }

    if (notes) {
      await locks.insertOne(lock, { session });
    }

    await db.collection('audit').insertOne({
      actor, reference: row._id, action: notes ? 'discovery-reviewed' : 'transcript-authorised',
      recordingHash: lock._id, at,
    }, { session });

    return true;
  }, { timeoutMS: 10000 }));
}
