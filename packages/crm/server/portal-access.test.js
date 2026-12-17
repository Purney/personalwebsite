// @vitest-environment node
import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createPortalReader } from './portal-access';
import { createPortalIndexes } from './portal-indexes';
import { portalOverview } from '../../../apps/portal/app/onboarding/overview';
import { readPilot, seedPilot, verifyPilot } from '../../../apps/crm/preview/portal-pilot.mjs';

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

it('isolates two fictional projects and refuses an altered or revoked preview', async () => {
  const pin = 'a'.repeat(64);
  const pilot = client.db('pilot_test');
  await seedPilot(pilot, pin);
  await seedPilot(pilot, pin);
  await verifyPilot(pilot, pin);
  const cedar = await readPilot(pilot, pin, 'cedar');
  expect(cedar.documents[0].title).toBe('Cedar Works · documents');
  expect(() => readPilot(pilot, pin, 'other')).toThrow();
  expect(await pilot.collection('portal_memberships').countDocuments()).toBe(0);
  expect(await pilot.collection('pilot_portal_memberships').countDocuments()).toBe(2);
  await expect(readPilot(pilot, 'b'.repeat(64))).rejects.toThrow();

  const result = await readPilot(pilot, pin);
  const docs = pilot.collection('pilot_portal_documents');
  const original = await docs.findOne({ _id: result.documents[0].id });
  await docs.updateOne({ _id: original._id }, { $set: { title: 'Unexpected' } });
  await expect(readPilot(pilot, pin)).rejects.toThrow();
  await docs.replaceOne({ _id: original._id }, original);
  await pilot.collection('pilot_portal_memberships').updateOne(
    { companyId: original.companyId }, { $set: { status: 'revoked' } }
  );
  await seedPilot(pilot, pin);
  await expect(readPilot(pilot, pin)).rejects.toThrow();
});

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

it('renders only published titles and omits all other panels during archive access', async () => {
  const data = await read(agreementId);
  const page = portalOverview(data);

  for (const title of [document.title, ticket.title, input.title, milestone.title]) {
    expect(page).toContain(title);
  }

  expect(page).not.toMatch(/Different client|Different project|Private|Internal|secret/);
  const archive = portalOverview({ ...data, documentsOnly: true, documents: [{ title: '<img src=x> & notes' }] });
  expect(archive).toContain('&lt;img src=x&gt; &amp; notes');
  expect(archive).not.toMatch(/<img|Support history|Project milestones|Onboarding checklist/);
  expect(portalOverview({ documentsOnly: true, documents: [] })).toContain('No documents have been shared yet.');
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
