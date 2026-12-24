import { protect } from './private-fields.js';
import { createHash } from 'node:crypto';
import { matchContact, readEvent } from './records.js';
import { initialHold } from './live-sales.js';
import { initialiseSales, applyAction } from './tasks.js';
import { ownerSignature } from '../../../lib/scheduling/owner-request.js';

const endpoint = 'https://www.william-purnell.com/api/booking';
const uk = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/London', dateStyle: 'short', timeStyle: 'short',
});

export function pastCall(value) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) {
    return null;
  }

  const utc = Date.parse(value + 'Z');
  const matches = [utc, utc - 3600000].filter((date) =>
    Number.isFinite(date) && uk.format(date).replace(' ', 'T') === value);
  return matches.length === 1 && matches[0] > 0 && matches[0] <= Date.now() ? matches[0] : null;
}

function details(fields) {
  const take = (key) => fields.get(key)?.trim() || '';
  const person = { name: take('name'), company: take('company'), email: take('email').toLowerCase() };
  const id = take('request');
  const kind = take('kind');

  if (![...fields.keys()].every((key) => fields.getAll(key).length === 1) ||
      !/^[a-f0-9]{32}$/.test(id) || !['general', 'detail', 'audit'].includes(kind) ||
      !person.name || person.name.length > 100 || person.company.length > 120 ||
      !/^[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(person.email) || person.email.length > 254 ||
      /[<>\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(person.name + person.company)) {
    throw new Error('Check contact details');
  }

  return { id, kind, ...person };
}

export async function addManual(db, actor, mode, fields) {
  const call = mode === 'history';
  const client = mode === 'client';
  const input = details(fields);
  const note = fields.get('note')?.trim() || '';
  const start = call ? pastCall(fields.get('start')) : null;
  const event = readEvent({
    ...input, start, revision: 1, type: call ? 'confirmed' : 'enquiry',
    id: createHash('sha256').update('owner-entry:' + input.id).digest('hex').slice(0, 32),
  });

  if (!actor || !event || !['prospect', 'client', 'history'].includes(mode) ||
      note.length > 2000 || (call && fields.get('attended') !== 'yes')) {
    throw new Error('Invalid manual entry');
  }

  return db.client.withSession((session) => session.withTransaction(async () => {
    const records = db.collection('opportunities');
    const links = await matchContact(db, event, session);
    const salesHold = await initialHold(db, event, session);

    if (links.review || (client && salesHold)) {
      throw new Error('Check existing contact');
    }

    if (!call && await records.findOne({
      contactId: links.contactId, ...(client ? { outcome: 'client' } : { outcome: { $ne: 'unsuccessful' } }),
    }, { session })) {
      return links.contactId;
    }

    const now = new Date();
    const row = {
      _id: event.source, ...links, manual: mode, note: protect(db, event.source, ['manual'], note), kind: event.kind, start: event.start,
      order: event.order, status: event.type, createdAt: now, updatedAt: now, salesHold,
    };
    row.sales = initialiseSales(row, +now);

    if (call) {
      // The owner confirms an actual conversation, including calls shorter than a booked slot.
      row.sales.history = [];
      row.sales.tasks = [];
      row.sales.stage = 'attended';
      row.sales.attendance = 'attended';
      row.sales.history.push({ at: start, label: 'Confirm attendance' });
      applyAction(row.sales, 'remind', +now);
    } else if (client) {
      row.outcome = 'client';
      row.sales.stage = 'won';
      row.sales.tasks = [];
      row.sales.history = [{ at: +now, label: 'Existing client added' }];
    }

    await records.insertOne(row, { session });
    await db.collection('audit').insertOne({ actor, action: 'manual-' + mode, reference: row._id, at: now }, { session });
    return row.contactId;
  }));
}

async function booking(body, headers, transport) {
  const response = await transport(endpoint, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body), cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(45000),
  });

  if (!response.ok) {
    throw new Error('Check availability');
  }

  return response.json();
}

export async function slots(transport = fetch) {
  const result = await booking({ action: 'slots' }, {}, transport);
  return result.slots.filter((slot) => Number.isSafeInteger(slot) && slot > Date.now());
}

export async function schedule(db, actor, fields, transport = fetch, env = process.env) {
  const { id, ...guest } = details(fields);
  const delivery = fields.get('delivery');

  if (fields.getAll('delivery').length !== 1 || !['owner-quiet', 'owner', 'client', 'skip-quiet', 'skip'].includes(delivery)) {
    throw new Error('Choose how to contact the guest');
  }

  const quiet = delivery.endsWith('-quiet');
  const questions = delivery.split('-')[0];
  const topic = fields.get('topic')?.trim();
  const start = Number(fields.get('start'));

  if (!actor || fields.get('confirm') !== 'yes' || env.VERCEL_ENV !== 'production' ||
      env.CRM_SYNC_ENABLED !== 'true' || !(env.CRM_SYNC_SECRET?.length >= 32) ||
      !topic || topic.length > 500 || /[<>\x00-\x1f]/.test(topic) ||
      !Number.isSafeInteger(start) || start <= Date.now()) {
    throw new Error('Booking not approved');
  }

  const lock = createHash('sha256').update('email:' + guest.email).digest('hex');

  if (await db.collection('match_locks').findOne({ _id: lock, optedOut: true })) {
    throw new Error('Review opt-out');
  }

  const body = { action: 'create', requestId: id, ...guest, start, topic, quiet, questions, zone: 'Europe/London' };
  await db.collection('audit').insertOne({
    _id: 'owner-booking:' + id, actor, quiet, questions, action: 'approve-booking', at: new Date(),
  });
  const result = await signedBooking(body, transport, env);

  return {
    confirmed: result.status === 'confirmed' && result.start === start, quiet, questions,
    preparationToken: questions === 'owner' ? result.preparationToken : undefined,
  };
}

async function signedBooking(body, transport, env) {
  const stamp = String(Date.now());

  return booking(body, {
    'x-owner-time': stamp, 'x-owner-booking': ownerSignature(body, stamp, env.CRM_SYNC_SECRET),
  }, transport);
}

export async function reopenQuestions(db, id, transport = fetch, env = process.env) {
  const row = await db.collection('opportunities').findOne({
    _id: 'booking:' + id, questions: 'owner', status: 'confirmed', prepared: false,
    start: { $gt: new Date() }, outcome: { $ne: 'unsuccessful' },
  });

  if (!row || env.VERCEL_ENV !== 'production' || env.CRM_SYNC_ENABLED !== 'true' || !(env.CRM_SYNC_SECRET?.length >= 32)) {
    throw new Error('Questions unavailable');
  }

  const result = await signedBooking({
    action: 'owner-questions', id, revision: Math.floor(row.order / 10),
  }, transport, env);

  return result.preparationToken;
}
