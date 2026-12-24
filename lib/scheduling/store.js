import { requireSecureTransport } from '../database-security';
import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { availableTimes, day, minute } from './times';
import { digest, requireBooking } from './security';
import { queueChange, syncEnabled } from './crm-outbox';

let connection;

export async function initialise(db) {
  const topology = await db.command({ hello: 1 });

  if (!topology.setName && topology.msg !== 'isdbgrid') {
    throw new Error('Bookings require a MongoDB replica set or sharded cluster.');
  }

  await db.collection('discovery_calls').createIndexes([
    { key: { slots: 1 }, unique: true, sparse: true, name: 'reserved_times' },
    { key: { due_at: 1 }, name: 'delivery_queue' },
    { key: { starts_at: 1 }, name: 'retention' },
  ]);
  await db.collection('discovery_limits').createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 });
  if (syncEnabled()) {
    await db.collection('crm_enquiries').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  }
  await db.collection('discovery_locks').updateOne(
    { _id: 'organiser' },
    { $setOnInsert: { version: 0 } },
    { upsert: true },
  );

  return db;
}

async function connect() {
  if (process.env.VERCEL_ENV === 'production' && process.env.MONGODB_DB !== 'wp_booking_production') {
    throw new Error('Unexpected booking database');
  }

  const client = new MongoClient(process.env.MONGODB_URI, {
    appName: 'wp-booking',
    tls: true,
    maxPoolSize: 5,
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
    waitQueueTimeoutMS: 5000,
  });

  try {
    requireSecureTransport(client, process.env.VERCEL_ENV === 'production');
    await client.connect();

    return await initialise(client.db(process.env.MONGODB_DB));
  } catch (error) {
    await client.close();
    throw error;
  }
}

export function database() {
  if (!connection) {
    connection = connect().catch((error) => {
      connection = undefined;
      throw error;
    });
  }

  return connection;
}

export async function throttle(db, key, limit) {
  const fresh = { $lte: [{ $ifNull: ['$expires_at', new Date(0)] }, '$$NOW'] };
  const result = await db.collection('discovery_limits').findOneAndUpdate(
    { _id: digest('limit:' + key) },
    [{
      $set: {
        hits: { $cond: [fresh, 1, { $add: ['$hits', 1] }] },
        expires_at: { $cond: [fresh, { $add: ['$$NOW', 15 * minute] }, '$expires_at'] },
      },
    }],
    { upsert: true, returnDocument: 'after' },
  );

  requireBooking(result.hits <= limit, 429, 'Too many requests. Please wait 15 minutes.');
}

export async function reserved(db, session) {
  const calls = await db.collection('discovery_calls').find(
    { slots: { $gt: new Date() } },
    { projection: { slots: 1 }, session },
  ).toArray();

  return calls.flatMap((call) => call.slots.map(Number));
}

export function lookup(db, id) {
  return db.collection('discovery_calls').findOne({ _id: id });
}

export function checkActive(row, revision) {
  requireBooking(
    row?.state === 'confirmed' && row.revision === revision && Number(row.starts_at) > Date.now(),
    409,
    'This appointment changed. Check your latest email or contact William.',
  );
}

export async function reserve(db, { id, kind, start, guest, revision, action, quiet = false, questions }) {
  const calls = db.collection('discovery_calls');

  return db.client.withSession((session) => session.withTransaction(async () => {
    // The shared write makes concurrent transactions retry the daily capacity check.
    await db.collection('discovery_locks').updateOne({ _id: 'organiser' }, { $inc: { version: 1 } }, { session });
    const current = await calls.findOne({ _id: id }, { session });

    if (action === 'create' && current) {
      requireBooking(
        current.kind === kind && Number(current.starts_at) === start && current.guest.email === guest.email &&
        current.revision === 1 && Boolean(current.quiet) === quiet && current.questions === questions,
        409,
        'This request was already used. Please check your email.',
      );

      return current;
    }

    if (action !== 'create') {
      checkActive(current, revision);
      requireBooking(!(current.lease_until > new Date()), 409, 'An update is in progress. Try again shortly.');
    }

    if (action !== 'cancel') {
      const times = availableTimes(Date.now(), [], await reserved(db, session), Number(current?.starts_at));
      requireBooking(times.includes(start), 409, 'Please choose another available time.');
    }

    const now = new Date();
    const startsAt = action === 'cancel' ? current.starts_at : new Date(start);
    const fields = {
      starts_at: startsAt,
      previous_start: current?.starts_at ?? null,
      slots: action === 'move' ? [startsAt, current.starts_at] : [startsAt],
      attempts: 0,
      due_at: now,
      updated_at: now,
    };

    if (action === 'create') {
      const call = {
        ...(syncEnabled() ? { crmEligible: true } : {}),
        ...(questions ? { quiet, questions } : {}),
        ...fields, _id: id, id, kind, guest, revision: 1, state: 'creating',
        meet: null, sent: [], lease_until: null,
      };
      await calls.insertOne(call, { session });

      return call;
    }

    return calls.findOneAndUpdate(
      { _id: id },
      { $set: { ...fields, state: action === 'move' ? 'moving' : 'cancelling' } },
      { session, returnDocument: 'after' },
    );
  }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, timeoutMS: 10000 }));
}

function ready() {
  const now = new Date();

  return {
    due_at: { $lte: now },
    $or: [{ lease_until: null }, { lease_until: { $lte: now } }],
  };
}

export async function claim(db, id) {
  const call = await db.collection('discovery_calls').findOneAndUpdate(
    { _id: id, ...ready() },
    {
      $set: { lease_until: new Date(Date.now() + 2 * minute), lease_id: randomUUID() },
      $inc: { attempts: 1 },
    },
    { returnDocument: 'after' },
  );

  return call ?? undefined;
}

export async function save(db, call, due, release = true) {
  const { state, starts_at, previous_start, revision, meet, sent } = call;
  const fields = { state, starts_at, previous_start, revision, meet, sent, due_at: due, updated_at: new Date() };
  const update = { $set: fields };

  if (release) {
    Object.assign(fields, { attempts: 0, lease_until: null, lease_id: null });
  }

  if (state === 'cancelled' || state === 'failed') {
    update.$unset = { slots: '' };
  } else {
    fields.slots = [starts_at, previous_start].filter(Boolean);
  }

  const saved = await db.collection('discovery_calls').findOneAndUpdate(
    { _id: call.id, lease_id: call.lease_id },
    queueChange(update, call),
    { returnDocument: 'after' },
  );

  requireBooking(saved, 409, 'An update is in progress.');

  return saved;
}

export async function retry(db, call) {
  await db.collection('discovery_calls').updateOne(
    { _id: call.id, lease_id: call.lease_id },
    { $set: {
      lease_until: null,
      lease_id: null,
      due_at: call.attempts >= 12 ? null : new Date(Date.now() + minute),
    } },
  );
}

export async function dueJobs(db) {
  const calls = db.collection('discovery_calls');
  await calls.deleteMany({
    starts_at: { $lt: new Date(Date.now() - 30 * day) },
    state: { $in: ['confirmed', 'cancelled', 'failed'] },
    due_at: null,
    attempts: 0,
  });

  return calls.find(ready(), { projection: { id: 1 } }).sort({ due_at: 1 }).limit(8).toArray();
}
