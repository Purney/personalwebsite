// @vitest-environment node
import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createPortalReader } from './portal-access';
import { createPortalIndexes } from './portal-indexes';

const identityId = '1'.repeat(32);
const companyId = '2'.repeat(32);
const agreementId = '3'.repeat(32);
const other = '4'.repeat(32);
const document = { id: '5'.repeat(32), title: 'Issue sheet' };
const milestone = { id: '6'.repeat(32), title: 'Demo' };
const input = { id: 'b'.repeat(32), title: 'Drawing sample requested' };
const ticket = { id: 'c'.repeat(32), title: 'Awaiting review' };
const end = new Date('2027-03-01T00:00:00Z');
const expiry = end.getTime() + 60 * 86400000;

let server;
let client;
let db;
let memberships;
let read;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  client = await MongoClient.connect(server.getUri());
  db = client.db('portal_test');
  await createPortalIndexes(db);
  memberships = db.collection('portal_memberships');
  read = createPortalReader(db, async () => identityId);

  const scope = { companyId, agreementId, published: true };

  for (const [collection, item] of [
    ['portal_documents', document], ['portal_milestones', milestone], ['portal_inputs', input], ['portal_tickets', ticket],
  ]) {
    await db.collection(collection).insertMany([
      { ...scope, _id: item.id, title: item.title, privateNotes: 'Internal', driveId: 'secret' },
      { ...scope, _id: '7'.repeat(32), title: 'Private', published: false },
      { ...scope, _id: '8'.repeat(32), title: 'Different client', companyId: other },
      { ...scope, _id: '9'.repeat(32), title: 'Different project', agreementId: other },
      { ...scope, _id: 'a'.repeat(32), title: 'Invalid', companyId: [companyId, other] },
    ]);
  }
}, 120000);

beforeEach(async () => {
  await memberships.deleteMany({});
  await memberships.insertOne({
    identityId,
    companyId,
    agreementId,
    status: 'active',
    depositVerified: true,
    serviceEndsAt: null,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await client?.close();
  await server?.stop();
});

it('returns only published titles and IDs within one company and agreement', async () => {
  expect(await read(agreementId)).toEqual({
    documentsOnly: false,
    documents: [document],
    milestones: [milestone],
    inputs: [input],
    tickets: [ticket],
  });
  expect(await read(other)).toBeNull();
});

it('rejects missing, unrelated and malformed identities and agreement IDs', async () => {
  for (const value of [null, other, { $ne: null }, [identityId], '']) {
    const untrusted = createPortalReader(db, async () => value);

    expect(await untrusted(agreementId)).toBeNull();
    expect(await read(value)).toBeNull();
  }
});

it.each([
  { status: 'revoked' },
  { status: ['active'] },
  { depositVerified: false },
  { companyId: null },
  { serviceEndsAt: 'unknown' },
])('rechecks membership after a change to %o', async (change) => {
  expect(await read(agreementId)).toBeTruthy();
  await memberships.updateOne({ identityId }, { $set: change });
  expect(await read(agreementId)).toBeNull();
});

it('limits access at service end and denies it exactly 60 days later', async () => {
  await memberships.updateOne({ identityId }, { $set: { serviceEndsAt: end } });
  const now = vi.spyOn(Date, 'now').mockReturnValue(end.getTime() - 1);

  expect((await read(agreementId)).milestones).toEqual([milestone]);

  for (const instant of [end.getTime(), expiry - 1]) {
    now.mockReturnValue(instant);
    expect(await read(agreementId)).toEqual({ documentsOnly: true, documents: [document] });
  }

  now.mockReturnValue(expiry);
  expect(await read(agreementId)).toBeNull();
});

it('prevents conflicting memberships for the same identity and agreement', async () => {
  await expect(memberships.insertOne({ identityId, agreementId, companyId: other }))
    .rejects.toMatchObject({ code: 11000 });
});
