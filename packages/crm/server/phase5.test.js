// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, beforeEach, afterEach, expect, it, vi } from 'vitest';
import { flushOutbox, queueEnquiry, signedDelivery } from '../../../lib/scheduling/crm-outbox';
import { save } from '../../../lib/scheduling/store';
import { ownerRoutes } from '../../../apps/crm/app/workspace';
import { GET as notifications } from '../../../apps/crm/app/api/notifications/route';
import { receiveEvent, syntheticBooking } from './events';
import { createRecordIndexes } from './records';
import { encryptedSnapshot, restoreRehearsal } from './recovery';
import { changeInbox, notifyOwner, workspace } from './inbox';
import { classifyProspect, retentionReview } from './prospect-retention';

const secret = 'x'.repeat(40);
const origin = 'https://www.william-purnell.com';
const guest = { name: '<Test>', email: 'guest@example.com', company: 'Example' };
const event = {
  ...guest, id: 'a'.repeat(32), type: 'confirmed', revision: 1, start: Date.now(), kind: 'detail',
};
let server;
let client;
let db;

beforeAll(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  client = await MongoClient.connect(server.getUri());
}, 120000);

beforeEach(async () => {
  vi.stubEnv('CRM_SYNC_SECRET', secret);
  vi.stubEnv('CRM_SYNC_ENABLED', 'true');
  vi.stubEnv('CRM_ENQUIRIES_ENABLED', 'true');
  vi.stubEnv('VERCEL_ENV', 'production');
  db = client.db('records_test');
  await db.dropDatabase();
  await createRecordIndexes(db);
});

afterEach(() => vi.unstubAllEnvs());

afterAll(async () => {
  await client?.close();
  await server?.stop();
});

function receive(data, timestamp, key = secret) {
  const request = new Request(origin, signedDelivery(data, key, timestamp));

  return receiveEvent(request, () => db, secret);
}

it('excludes pre-activation bookings and honours the separate enquiry switch', async () => {
  const calls = db.collection('discovery_calls');
  const call = {
    _id: event.id, id: event.id, state: 'confirmed', revision: 1, kind: event.kind,
    lease_id: 'reminder', starts_at: event.start, guest,
  };

  await calls.insertOne(call);
  await save(db, call, null);
  expect((await calls.findOne()).crmPending).toBeUndefined();

  vi.stubEnv('CRM_ENQUIRIES_ENABLED', 'false');
  await queueEnquiry(db, event);
  expect(await db.collection('crm_enquiries').countDocuments()).toBe(0);

  const deliver = vi.fn();
  await flushOutbox(db, deliver);
  expect(deliver).not.toHaveBeenCalled();
});

it('keeps the booking confirmed across a lost acknowledgement and replays once', async () => {
  const calls = db.collection('discovery_calls');
  const call = {
    _id: event.id, id: event.id, state: 'confirmed', revision: 1, kind: event.kind,
    lease_id: 'worker', starts_at: event.start, crmEligible: true, guest: { ...guest, topic: 'private' },
  };

  await calls.insertOne(call);
  await save(db, call, null);

  const deliver = vi.fn(async (url, options) => {
    const result = await receiveEvent(new Request(url, options), () => db, secret);

    if (deliver.mock.calls.length === 1) {
      throw new Error('lost acknowledgement');
    }

    return result;
  });

  await flushOutbox(db, deliver);
  expect(deliver.mock.calls[0][1].body).not.toContain('private');
  expect(await calls.findOne()).toMatchObject({ state: 'confirmed', crmAttempts: 1 });
  await calls.updateOne({}, { $unset: { crmRetryAt: '' } });
  await flushOutbox(db, deliver);
  await flushOutbox(db, deliver);
  expect(deliver).toHaveBeenCalledTimes(2);
  expect((await calls.findOne()).crmPending).toEqual([]);
  expect(await db.collection('activities').countDocuments()).toBe(1);
  expect((await workspace(db)).opportunities).toHaveLength(1);
});

it('allows only the exact synthetic fixture in rehearsal and rolls back every write', async () => {
  const rehearse = (data) => receiveEvent(new Request(origin, signedDelivery(data, secret)), () => db, secret, true);

  expect((await rehearse(event)).status).toBe(400);
  expect((await rehearse(syntheticBooking)).status).toBe(204);
  expect((await rehearse(syntheticBooking)).status).toBe(204);

  for (const name of ['companies', 'contacts', 'opportunities', 'activities', 'audit', 'match_locks', 'inbox']) {
    expect(await db.collection(name).countDocuments()).toBe(0);
  }
});

it('rejects incorrect signatures, stale timestamps, oversized bodies and invalid fields', async () => {
  expect((await receive(event, Date.now(), 'wrong')).status).toBe(401);
  expect((await receive(event, Date.now() - 310000)).status).toBe(401);
  expect((await receive({ ...event, name: 'x'.repeat(5000) })).status).toBe(413);
  expect((await receive({ ...event, revision: 0 })).status).toBe(400);
  expect(await db.collection('activities').countDocuments()).toBe(0);
});

it('retains history without reopening cancelled work and flags ambiguous matches', async () => {
  await receive(event);
  await receive({ ...event, type: 'cancelled', revision: 2 });
  await receive({ ...event, revision: 2 });
  await receive({ ...event, type: 'prepared' });
  await receive({ ...event, id: 'b'.repeat(32), email: 'other@example.com' });

  const data = await workspace(db);
  expect(data.activities).toHaveLength(5);
  expect(data.unread).toHaveLength(3);
  expect(data.opportunities.find((item) => item.email === guest.email))
    .toMatchObject({ status: 'cancelled', prepared: true });
  expect(data.opportunities.find((item) => item.email !== guest.email).review).toBe(true);

});

it('restores an authenticated snapshot in isolation with outbound mail paused', async () => {
  await changeInbox(db, 'owner', 'email', 'on');
  await receive(event);
  await receive({ ...event, revision: 2 });
  await db.collection('sessions').insertOne({ token: 'excluded' });

  const key = randomBytes(32);
  const archive = await encryptedSnapshot(db, key);
  const restored = client.db('crm_restore_test');
  const damaged = Buffer.from(archive);
  damaged[damaged.length - 1] ^= 1;

  expect(archive.includes(Buffer.from(guest.email))).toBe(false);
  await expect(restoreRehearsal(db, key, archive)).rejects.toThrow();
  await expect(restoreRehearsal(restored, key, damaged)).rejects.toThrow();
  await expect(restoreRehearsal(restored, randomBytes(32), archive)).rejects.toThrow();
  expect(await restored.listCollections().hasNext()).toBe(false);

  const captured = await restoreRehearsal(restored, key, archive);
  expect(captured).toBeInstanceOf(Date);
  expect(await restored.collection('sessions').countDocuments()).toBe(0);

  for (const { name } of await restored.listCollections().toArray()) {
    expect(await restored.collection(name).countDocuments()).toBe(await db.collection(name).countDocuments());
  }

  const data = await workspace(restored);
  expect(data.activities).toHaveLength(2);
  expect(data.opportunities[0].email).toBe(guest.email);
  expect(data).toMatchObject({ email: false, pending: 0, failed: 2 });
  await expect(restoreRehearsal(restored, key, archive)).rejects.toThrow();
});

it('requires an explicit outcome, clamps month ends and reopens on fresh website activity', async () => {
  await receive({ ...event, type: 'cancelled' });
  const source = 'booking:' + event.id;
  const key = source + ':13:0:';
  const end = new Date('2027-02-28T14:00:00Z');
  await db.collection('opportunities').updateOne({ _id: source }, {
    $set: { updatedAt: new Date('2026-11-30T14:00:00Z') },
  });

  expect((await retentionReview(db, end))[0].state).toBe('classify');
  expect(await classifyProspect(db, 'owner', key + 'unsuccessful')).toBe(true);
  expect(await classifyProspect(db, 'owner', key + 'client')).toBe(false);
  expect((await retentionReview(db, new Date(+end - 1)))[0].state).toBe('scheduled');
  expect((await retentionReview(db, end))[0].state).toBe('due');
  await receive({ ...event, revision: 2 });
  expect((await retentionReview(db))[0].state).toBe('open');
  expect(await db.collection('audit').countDocuments({ action: 'retention-unsuccessful' })).toBe(1);
});

it('protects paying clients, future bookings and ambiguous matches across opportunities', async () => {
  await receive({ ...event, start: Date.now() + 86400000 });
  await receive({ ...event, id: 'b'.repeat(32), type: 'enquiry', start: null });
  const key = 'booking:' + event.id + ':11:0:';

  expect(await classifyProspect(db, 'owner', key + 'unsuccessful')).toBe(false);
  expect(await classifyProspect(db, 'owner', key + 'client')).toBe(true);
  await receive({ ...event, revision: 2, type: 'cancelled' });
  const groups = await retentionReview(db);
  expect(groups).toHaveLength(1);
  expect(groups[0].links).toHaveLength(2);
  expect(groups[0].state).toBe('client');

  await receive({ ...event, id: 'c'.repeat(32), name: 'Another person' });
  expect((await retentionReview(db)).map((group) => group.state)).toEqual(['match', 'client']);
});

it('restricts the dashboard and audits owner actions', async () => {
  await receive(event);
  const url = origin + '/crm';
  const connect = vi.fn(() => db);
  const auth = { resolveOwner: vi.fn().mockResolvedValueOnce(null).mockResolvedValue('owner') };
  const handle = ownerRoutes(auth, connect, true);

  expect(await (await handle(new Request(url))).text()).not.toContain(guest.email);
  expect(connect).not.toHaveBeenCalled();

  const result = await handle(new Request(url));
  expect(result.headers.get('cache-control')).toContain('no-store');
  const page = await result.text();
  expect(page).toContain('&lt;Test&gt;');
  expect(page).toContain('Prospect retention');
  expect(page).toContain('Mark paying client');

  const body = new URLSearchParams({ read: (await workspace(db)).unread[0]._id }).toString();
  const headers = { origin, 'content-type': 'application/x-www-form-urlencoded', 'content-length': String(body.length) };

  expect((await handle(new Request(url, { method: 'POST', body, headers: { ...headers, origin: 'https://example.com' } }))).status).toBe(403);
  expect((await handle(new Request(url, { method: 'POST', body, headers }))).status).toBe(303);
  expect((await workspace(db)).unread).toHaveLength(0);
  expect(await db.collection('audit').countDocuments({ action: 'read' })).toBe(1);

  const contact = new URLSearchParams({ retention: 'booking:' + event.id + ':11:0:contact' }).toString();
  const submit = () => handle(new Request(url, {
    method: 'POST', body: contact, headers: { ...headers, 'content-length': String(contact.length) },
  }));

  expect((await submit()).status).toBe(303);
  expect((await submit()).status).toBe(409);
  expect(await db.collection('audit').countDocuments({ action: 'retention-contact' })).toBe(1);
});

it('keeps enquiries queued while disabled and holds uncertain mail for review', async () => {
  await changeInbox(db, 'owner', 'email', 'on');
  await queueEnquiry(db, event);
  const deliver = vi.fn((url, options) => receiveEvent(new Request(url, options), () => db, secret));

  vi.stubEnv('CRM_SYNC_ENABLED', 'false');
  await flushOutbox(db, deliver);
  expect(deliver).not.toHaveBeenCalled();
  vi.stubEnv('CRM_SYNC_ENABLED', 'true');
  await flushOutbox(db, deliver);
  expect(await db.collection('crm_enquiries').countDocuments()).toBe(0);

  const send = vi.fn().mockRejectedValueOnce(new Error('timeout'));
  await expect(notifyOwner(db, send)).rejects.toThrow('timeout');
  expect(await notifyOwner(db, send)).toBe(false);
  expect((await workspace(db)).failed).toBe(1);
  expect(JSON.stringify(send.mock.calls)).not.toContain(guest.email);

  vi.stubEnv('CRM_WORKSPACE_ENABLED', 'true');
  vi.stubEnv('CRM_MAILGUN_KEY', 'test');
  vi.stubEnv('CRON_SECRET', secret);
  expect((await notifications(new Request(origin))).status).toBe(401);
});
