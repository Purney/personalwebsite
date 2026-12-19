// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { MongoClient } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { digest } from './commercial.js';
import { applyProject, projectVersion } from './live-project.js';
import { googleSession, inspectFolder, paidProject, provisionFolder, supportBatch, syncWorkspace } from './workspace-sync.js';

const now = Date.UTC(2027, 0, 26);
const label = 'Label_1';
const terms = { deposit: 137500, signing: 'manual' };
const hash = digest(terms);
const row = {
  _id: 'booking:' + 'a'.repeat(32), outcome: 'client', status: 'confirmed', contactId: 'person',
  sales: { stage: 'won' }, quote: {
    id: 'one', contact: 'person', versions: [{ hash, terms }], approval: { hash }, signature: { hash },
  },
  project: { revision: 1, hash, terms, handover: { at: now - 10000 } },
};
const owner = 'hello@william-purnell.com';
const folder = (id, name, parent) => ({
  id, name, parents: [parent], mimeType: 'application/vnd.google-apps.folder', trashed: false,
  permissions: [{ role: 'owner', type: 'user', emailAddress: owner }],
});
let server;
let client;
let db;

beforeAll(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  client = await MongoClient.connect(server.getUri());
}, 120000);

afterAll(async () => {
  await client?.close();
  await server?.stop();
}, 60000);

beforeEach(async () => {
  db = client.db('workspace_fixture');
  await db.dropDatabase();
  await db.collection('opportunities').insertOne(structuredClone(row));
  await db.collection('contacts').insertOne({ _id: 'person', email: 'client@example.org' });
});

function mailApi(path) {
  if (path.includes('/labels/')) {
    return { id: label, type: 'user', name: 'CRM Support' };
  }

  if (path.includes('/messages?')) {
    expect(path).toContain('labelIds=Label_1');
    return { messages: [{ id: 'abc' }] };
  }

  expect(path).toContain('format=metadata');
  return {
    id: 'abc', internalDate: String(now), labelIds: [label], payload: { headers: [
      { name: 'From', value: 'Test <client@example.org>' }, { name: 'Subject', value: 'Issue sheet upload' },
    ] },
  };
}

it('requests the count and advances the check time even when the label is empty', async () => {
  await supportBatch(db, (path) => {
    if (path.includes('/labels/')) {
      return mailApi(path);
    }

    const query = new URL(path).searchParams;
    expect(query.get('fields').split(',')).toContain('resultSizeEstimate');
    return { resultSizeEstimate: 0 };
  }, label, now);

  expect(await db.collection('preferences').findOne({ _id: 'workspace-gmail' }))
    .toMatchObject({ page: null, checked: new Date(now) });
  expect(await db.collection('opportunities').countDocuments({ 'project.tickets': { $exists: true } })).toBe(0);
});

it('deduplicates across scans and requires owner confirmation and deadline', async () => {
  await supportBatch(db, mailApi, label, now);
  await supportBatch(db, mailApi, label, now);
  const saved = await db.collection('opportunities').findOne({});
  expect(saved.project.tickets).toHaveLength(1);
  expect(saved.project.tickets[0]).toMatchObject({ tag: 'Issue sheet', status: 'draft', due: null });
  const form = new URLSearchParams({ version: projectVersion(saved), action: 'open', index: 0, tag: 'Issue sheet' });
  expect(() => applyProject(saved, form, now)).toThrow();
  const reject = new URLSearchParams({ version: projectVersion(saved), action: 'reject-mail', index: 0 });
  expect(applyProject(saved, reject, now).tickets).toHaveLength(0);
  form.set('verified', 'yes');
  form.set('due', '2027-01-27T09:00');
  expect(applyProject(saved, form, now).tickets[0].status).toBe('open');
});

it('holds ambiguous matches with no subject, sender or ticket', async () => {
  await db.collection('opportunities').insertOne({ ...row, _id: 'booking:' + 'b'.repeat(32) });
  await supportBatch(db, mailApi, label, now);
  expect(await db.collection('preferences').findOne({ review: true })).toEqual({
    _id: expect.stringMatching(/^workspace-email:/), at: new Date(now), review: true,
  });
  expect(await db.collection('opportunities').countDocuments({ 'project.tickets': { $exists: true } })).toBe(0);
});

it('rejects changed labels, shared folders, incorrect payments and excess OAuth scopes', async () => {
  await expect(supportBatch(db, () => ({ ...mailApi('/labels/'), name: 'Other' }), label, now)).rejects.toThrow();
  await expect(inspectFolder(() => ({ ...folder('root', 'CRM Client Files', 'parent'), permissions: [] }),
    'root', 'parent', 'CRM Client Files')).rejects.toThrow();
  expect(paidProject(row, { rows: [] })).toBe(false);
  const env = { VERCEL_ENV: 'production', CRM_WORKSPACE_GOOGLE_ID: 'id', CRM_WORKSPACE_GOOGLE_SECRET: 'secret',
    CRM_WORKSPACE_GOOGLE_REFRESH: 'fixture' };
  const request = vi.fn(async () => Response.json({ scope: 'mail', access_token: 'test' }));
  await syncWorkspace(db, env, request);
  expect(request).not.toHaveBeenCalled();
  await expect(googleSession(env, request)).rejects.toThrow();
});

it('reuses a reserved ID after an uncertain create and verifies private ownership', async () => {
  const plan = { agreement: digest('one'), stage: 'deposit', quoteHash: hash, amountPence: terms.deposit,
    reference: digest('ref'), providerHash: digest('invoice'), customerHash: digest('client'), signedAt: now };
  await db.collection('preferences').insertMany([
    { ...plan, _id: 'live-binding:' + digest(1) },
    { ...plan, _id: 'live-receipt:' + digest(2), type: 'invoice.paid', paidInFull: true, received: new Date(now),
      objectHash: plan.providerHash, created: now / 1000, paymentHash: digest('cash') },
  ]);
  let created;
  const api = vi.fn(async (path, body) => {
    if (path.includes('/generateIds')) {
      return { ids: ['unique'] };
    }

    if (body) {
      expect(body.parents).toEqual(['root']);
      expect(body.id).toBe('unique');

      if (!created) {
        created = folder(body.id, body.name, 'root');
        throw new Error('Timeout');
      }

      return null;
    }

    return path.includes('/root?') ? folder('root', 'CRM Client Files', 'parent') : created;
  });

  await expect(provisionFolder(db, api, row, 'root', 'parent', now)).rejects.toThrow('Timeout');
  const projects = db.collection('opportunities');
  await provisionFolder(db, api, await projects.findOne({}), 'root', 'parent', now);
  expect((await projects.findOne({})).project.driveChecked).toBe(now);
  expect(api.mock.calls.filter(([path]) => path.includes('/generateIds'))).toHaveLength(1);
});
