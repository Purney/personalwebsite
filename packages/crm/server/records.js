import { createHash, randomBytes } from 'node:crypto';
import { validId } from './portal-access.js';
import { qualification } from '../../../lib/scheduling/qualification.js';
import { initialHold, salesChange } from './live-sales.js';

const stages = { confirmed: 1, prepared: 2, cancelled: 3, enquiry: 1 };
const services = ['detail', 'audit', 'general'];

function id() {
  return randomBytes(16).toString('hex');
}

function clean(value, length) {
  return typeof value === 'string' && value.length <= length && !/[\x00-\x1f]/.test(value);
}

export function readEvent(input) {
  if (!input || !validId(input.id) || !services.includes(input.kind) ||
      typeof input.type !== 'string' || !Object.hasOwn(stages, input.type) ||
      !Number.isSafeInteger(input.revision) || input.revision < 1 || input.revision > 100000 ||
      !clean(input.email, 254) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email) ||
      !clean(input.name, 120) || !input.name.trim() || !clean(input.company, 120)) {
    return null;
  }

  const enquiry = input.type === 'enquiry';

  if (enquiry ? input.revision !== 1 || input.start !== null :
      !Number.isSafeInteger(input.start) || input.start < 1 || input.start > 8640000000000000) {
    return null;
  }

  const source = (enquiry ? 'enquiry:' : 'booking:') + input.id;

  return {
    source,
    ...(!enquiry && ['owner', 'client', 'skip'].includes(input.questions)
      ? { questions: input.questions, quiet: input.quiet === true } : {}),
    qualification: input.type === 'prepared' ? qualification(input.kind, input.qualification) : null,
    eventId: [source, input.revision, input.type].join(':'),
    order: input.revision * 10 + stages[input.type],
    kind: input.kind,
    type: input.type,
    start: enquiry ? null : new Date(input.start),
    name: input.name.trim(),
    email: input.email.toLowerCase(),
    company: input.company.trim(),
  };
}

export async function createRecordIndexes(db) {
  await db.collection('companies').createIndex({ match: 1 });
  await db.collection('contacts').createIndex({ email: 1 });
  await db.collection('opportunities').createIndex({ updatedAt: -1 });
  await db.collection('activities').createIndex({ source: 1, order: 1 });
  await db.collection('inbox').createIndex({ read: 1, createdAt: -1 });
  await db.collection('inbox').createIndex({ mail: 1, retryAt: 1 });
  await db.collection('audit').createIndex({ at: -1 });
  await db.collection('preferences').updateOne(
    { _id: 'owner' }, { $setOnInsert: { email: false } }, { upsert: true }
  );
}

export async function matchContact(db, event, session) {
  const match = event.company.toLowerCase().replace(/\s+/g, ' ');
  const contacts = db.collection('contacts');
  const companies = db.collection('companies');
  // Serialise matching on email and company so simultaneous calls cannot split a contact.
  const keys = ['email:' + event.email];

  if (match) {
    keys.push('company:' + match);
  }

  for (const key of keys.sort()) {
    await db.collection('match_locks').updateOne(
      { _id: createHash('sha256').update(key).digest('hex') },
      { $inc: { version: 1 } }, { upsert: true, session }
    );
  }

  const people = await contacts.find({ email: event.email }, { session }).limit(2).toArray();
  const firms = match ? await companies.find({ match }, { session }).limit(2).toArray() : [];
  const person = people[0];

  if (people.length === 1 && person.name.toLowerCase() === event.name.toLowerCase() &&
      person.companyMatch === match && (!match || (firms.length === 1 && firms[0]._id === person.companyId))) {
    return { contactId: person._id, companyId: person.companyId, review: false };
  }

  // A name alone cannot establish that two companies are the same organisation.
  const review = people.length > 0 || firms.length > 0;
  const companyId = match && !review ? id() : null;
  const contactId = id();

  if (companyId) {
    await companies.insertOne({ _id: companyId, name: event.company, match }, { session });
  }

  await contacts.insertOne({
    _id: contactId, name: event.name, email: event.email,
    companyId, companyMatch: match, suppliedCompany: event.company, review,
  }, { session });

  return { contactId, companyId, review };
}

export async function recordEvent(db, event, dryRun = false) {
  return db.client.withSession((session) => session.withTransaction(async () => {
    const activities = db.collection('activities');
    const opportunities = db.collection('opportunities');

    if (await activities.findOne({ _id: event.eventId }, { session })) {
      return 'duplicate';
    }

    const previous = await opportunities.findOne({ _id: event.source }, { session });
    const now = new Date();
    const current = !previous || previous.order < event.order;
    const status = event.type === 'prepared' ? 'confirmed' : event.type;
    const change = { type: event.type, source: event.source, order: event.order, start: event.start };
    const extra = {};

    if (current && event.questions) {
      extra.questions = event.questions;
      extra.quiet = event.quiet;
    }

    if (event.qualification && (!previous || (previous.status !== 'cancelled' &&
        previous.kind === event.kind && (previous.qualificationOrder || 0) < event.order))) {
      extra.qualification = event.qualification;
      extra.qualificationOrder = event.order;
    }

    if (current && event.start && event.type !== 'cancelled' &&
        (!previous || previous.start?.getTime() !== event.start.getTime())) {
      extra.briefReminder = { due: new Date(event.start.getTime() - 86400000), state: 'pending' };
    }

    if (current && event.type === 'cancelled') {
      extra.briefReminder = null;
    }

    if (!previous) {
      const links = await matchContact(db, event, session);
      const salesHold = await initialHold(db, event, session);
      await opportunities.insertOne({
        _id: event.source, ...links, ...extra, salesHold, kind: event.kind, status, start: event.start, order: event.order,
        prepared: event.type === 'prepared', createdAt: now, updatedAt: now,
      }, { session });
    } else if (current || event.type === 'prepared') {
      const fields = current ? { status, start: event.start, order: event.order, updatedAt: now } : {};

      if (current && previous.outcome === 'unsuccessful') {
        fields.outcome = 'open';
      }

      if (current) {
        Object.assign(fields, salesChange(previous, event, +now));
      }

      if (event.type === 'prepared') {
        fields.prepared = true;
      }

      await opportunities.updateOne({ _id: event.source }, { $set: { ...fields, ...extra } }, { session });
    }

    await activities.insertOne({ _id: event.eventId, ...change, receivedAt: now }, { session });
    await db.collection('audit').insertOne({
      actor: 'website', action: 'ingest', reference: event.eventId, at: now,
    }, { session });

    if (current) {
      const preference = await db.collection('preferences').findOne({ _id: 'owner' }, { session });
      await db.collection('inbox').insertOne({
        _id: event.eventId, ...change, read: false, createdAt: now,
        mail: preference?.email === true ? 'pending' : 'off', retryAt: now, attempts: 0,
      }, { session });
    }

    if (dryRun) {
      const notice = await db.collection('inbox').findOne({ _id: event.eventId }, { session });

      if (!notice || notice.source !== event.source) {
        throw new Error('Missing synthetic inbox entry');
      }

      await session.abortTransaction();

      return 'rolled-back';
    }

    return 'recorded';
  }, { timeoutMS: 10000 }));
}
