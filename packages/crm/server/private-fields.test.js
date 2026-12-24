// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { clientTicket, ownerProject, protectProject } from './private-fields.js';
import { checkAccess, credentialReview, permissions, requireSecureTransport } from '../../../lib/database-security.js';
import { databaseWarnings } from './database-review.js';

const db = { databaseName: 'crm_records_production' };
const key = randomBytes(32).toString('hex');

afterEach(() => {
  vi.unstubAllEnvs();
});

it('binds encrypted submissions, tickets and replies to their project and recipient', () => {
  vi.stubEnv('CRM_PRIVATE_FIELDS_KEY', key);
  const project = {
    inputs: [{ clientNote: 'Sensitive drawing register' }],
    review: { notes: 'Confidential outcome' },
    milestones: [{ version: 1, notes: 'Unpublished revision' }],
    tickets: [{
      ref: 'ref', client: 'member', at: 100, title: 'Internal defect', resolution: 'Private fix',
      conversation: [{ author: 'William', text: 'Confidential message', at: 110 }],
    }],
  };
  const saved = protectProject(db, 'one', project);

  for (const text of ['Sensitive drawing', 'Confidential', 'Unpublished', 'Internal defect', 'Private fix']) {
    expect(JSON.stringify(saved)).not.toContain(text);
  }

  expect(ownerProject('one', saved)).toEqual(project);
  expect(protectProject(db, 'one', saved)).toEqual(saved);
  expect(protectProject(db, 'one', project)).not.toEqual(saved);
  expect(() => ownerProject('other', saved)).toThrow();
  expect(clientTicket('one', saved.tickets[0]).conversation[0].text).toBe('Confidential message');
  expect(() => clientTicket('one', { ...saved.tickets[0], client: 'other' })).toThrow();
  saved.inputs[0].clientNote.payload = saved.tickets[0].title.payload;
  expect(() => ownerProject('one', saved)).toThrow();
});

it('prevents production writes with absent or shared keys', () => {
  const project = { inputs: [{ clientNote: 'private' }] };
  vi.stubEnv('CRM_PRIVATE_FIELDS_KEY', '');
  expect(() => protectProject(db, 'one', project)).toThrow();
  vi.stubEnv('CRM_PRIVATE_FIELDS_KEY', key);
  vi.stubEnv('CRM_BACS_KEY', key);
  expect(() => protectProject(db, 'one', project)).toThrow();
});

it('detects excessive, missing and cross-database privileges and rejects relaxed TLS', async () => {
  const roles = Object.entries(permissions.records).map(([collection, actions]) => ({
    resource: { db: db.databaseName, collection }, actions: [...actions],
  }));
  const command = async () => ({ authInfo: { authenticatedUserPrivileges: roles } });
  const inspect = () => checkAccess({ ...db, command }, 'records');
  expect(await inspect()).toBe('ok');
  roles[0].actions.push('remove');
  expect(await inspect()).toBe('excess');
  roles.shift();
  expect(await inspect()).toBe('missing');
  roles[0].resource.db = 'other';
  expect(await inspect()).toBe('excess');
  expect(() => requireSecureTransport({ options: { tls: true, tlsInsecure: true } })).toThrow();
  expect(() => requireSecureTransport({ options: { tls: false } })).toThrow();
  expect(() => requireSecureTransport({ options: { tls: true, srvHost: 'unknown.invalid' } }, true)).toThrow();
});

it('tracks credential age without retaining secrets and reports overdue checks', async () => {
  const uri = 'mongodb+srv://account:example@cluster.invalid/';
  const first = credentialReview(null, uri, key, 1);
  expect(JSON.stringify(first)).not.toContain('example');
  expect(credentialReview(first, uri + '?retryWrites=true', key, 2)).toEqual(first);
  expect(credentialReview(first, uri.replace('example', 'new'), key, 3).since).toBe(3);
  const state = { checked: first.review, crm: { ...first, status: 'ok' }, portal: { status: 'excess' } };
  const store = { collection: () => ({ findOne: async () => state }) };
  expect((await databaseWarnings(store, first.review)).join(' ')).toMatch(/rotation due/);
  expect((await databaseWarnings(store, first.review)).join(' ')).toMatch(/broader/);
  expect((await databaseWarnings(store, first.review + 86400000))[0]).toMatch(/overdue/);
});
