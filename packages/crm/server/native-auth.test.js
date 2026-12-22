// @vitest-environment node
import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { TOTP } from 'otpauth';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { cleanupDevices, nativeAuth, nativeIssuer } from './native-auth.js';
import { digest } from './commercial.js';
import { nativeLive, deviceRequest } from '../../../apps/crm/app/portal/device/handler.js';
import { previewAccounts, previewConfig } from '../../../apps/crm/app/portal/device/preview.js';
import { activationKey, invitationDigest } from './invitations.js';

const key = 'a'.repeat(64);
const email = 'sample@example.invalid';
const code = 'a'.repeat(22);
const grant = invitationDigest(code);
const env = { PORTAL_NATIVE_KEY: key, CRM_MAILGUN_KEY: 'fake', VERCEL_ENV: 'production',
  PORTAL_PREVIEW: Buffer.from(JSON.stringify({ grant, email })).toString('base64url') };
let server;
let client;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  client = await MongoClient.connect(server.getUri());
});

afterAll(async () => {
  await client?.close();
  await server?.stop();
});

it('isolates the invitation and rejects cross-site form submissions', async () => {
  expect(previewConfig(env)).toEqual({ grant, email });
  expect(nativeLive(env)).toBe(false);
  expect(previewConfig({ ...env, PORTAL_LIVE: 'enabled' })).toBeNull();
  expect(previewConfig({ ...env, PORTAL_NATIVE_KEY: '' })).toBeNull();
  const db = client.db('preview');
  const accounts = previewAccounts(db, { grant, email });
  await db.collection('welcome_preview').insertOne({ _id: grant, expires: Date.now() + 60000 });
  expect(await accounts.invited(grant, 'other@example.invalid')).toBe(false);
  expect(await accounts.invited(grant, email)).toBe(true);
  const verified = { issuer: nativeIssuer, subject: 'one', email };
  await accounts.redeem(grant, verified);
  await expect(accounts.redeem(grant, verified)).rejects.toThrow();
  expect(await accounts.identity(nativeIssuer, 'other')).toBeNull();
  await expect(accounts.project('other')).rejects.toThrow();
  const view = await accounts.project(grant);
  const fields = new URLSearchParams({ version: view.version, action: 'input', index: '0', text: 'private sample' });
  const second = accounts.choices[1].key;
  await expect(accounts.submit(grant, fields, second)).rejects.toThrow();
  await expect(accounts.project(grant, 'unknown')).rejects.toThrow();
  await accounts.submit(grant, fields);
  expect((await accounts.project(grant, second)).requests[0].requested).toBe(true);
  expect((await accounts.project(grant)).requests[0].requested).toBe(false);
  await expect(accounts.submit(grant, fields)).rejects.toThrow();
  expect(JSON.stringify(await db.collection('welcome_preview').findOne())).not.toContain('private sample');

  const act = vi.fn();
  await expect(deviceRequest(new Request(nativeIssuer, { method: 'POST', body: '{}',
    headers: { 'content-type': 'application/json', origin: 'https://example.com' } }), { auth: { act } })).rejects.toThrow();
  expect(act).not.toHaveBeenCalled();
});

it('keeps legacy links bound to the invited inbox and requires separate verification', async () => {
  const db = client.db('linked');
  const link = activationKey(code);
  const accounts = previewAccounts(db, { grant, email, linkDigest: invitationDigest(link) });
  const send = vi.fn();
  const auth = nativeAuth(db, { space: 'preview', key, accounts, send });
  await auth.prepare();

  const start = (fields) => auth.act({ action: 'setup', link, ...fields }, '', '', 'local');
  const table = db.collection('welcome_preview');
  await table.insertOne({ _id: grant, expires: Date.now() - 1 });
  await expect(start()).rejects.toThrow();
  await table.updateOne({ _id: grant }, { $set: { expires: Date.now() + 60000 } });
  await expect(start({ link: grant })).rejects.toThrow();
  await expect(start({ link: invitationDigest(link) })).rejects.toThrow();
  await expect(start({ email: 'other@example.invalid' })).rejects.toThrow();
  await expect(start({ code })).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();

  const result = await start();
  expect(Object.keys(result).sort()).toEqual(['flow', 'verify']);
  expect(send.mock.calls[0][0]).toBe(email);
  expect(await accounts.invited(grant, email)).toBe(true);
  await expect(auth.act({ action: 'register' }, result.flow, '', 'local')).rejects.toThrow();
  await accounts.redeem(grant, { issuer: nativeIssuer, subject: 'registered', email });
  await expect(start()).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
});

it('opens new invitations without email, only signing in after successful enrolment', async () => {
  const db = client.db('direct');
  const link = activationKey(code);
  const accounts = previewAccounts(db, { grant, email, linkDigest: invitationDigest(link), directSetup: true });
  const send = vi.fn();
  const auth = nativeAuth(db, { space: 'preview', key, accounts, send });
  await auth.prepare();
  await db.collection('welcome_preview').insertOne({ _id: grant, expires: Date.now() + 60000 });
  const start = () => auth.act({ action: 'setup', link }, '', '', 'test');
  const first = await start();
  expect(first.choose).toBe(true);
  expect(first.session).toBeUndefined();
  expect(await accounts.invited(grant, email)).toBe(true);
  const otp = await auth.act({ action: 'otp' }, (await start()).flow, '', 'test');
  const setup = { action: 'confirm', password: 'a fictional password for testing',
    code: new TOTP({ secret: otp.secret }).generate() };
  const result = await auth.act(setup, otp.flow, '', 'test');
  expect((await auth.session(result.session)).member).toBe(grant);
  expect(send).not.toHaveBeenCalled();
  await expect(start()).rejects.toThrow();
  await expect(auth.act(setup, otp.flow, '', 'test')).rejects.toThrow();
});

it('only purges unlinked live credentials after the grace period', async () => {
  const db = client.db('cleanup');
  const users = db.collection('device_live');
  const created = Date.now() - 7200000;
  await users.insertMany([{ subject: 'kept', created }, { subject: 'removed', created },
    { subject: 'new', created: Date.now() }]);
  await db.collection('preferences').insertOne({ _id: 'client-binding:' + digest([nativeIssuer, 'kept']) });
  await cleanupDevices(db, env, db);
  expect(await users.countDocuments()).toBe(3);
  await cleanupDevices(db, { VERCEL_ENV: 'production', PORTAL_NATIVE_LIVE: 'enabled',
    PORTAL_LIVE: 'enabled', PORTAL_TEST_SIGNIN: 'disabled' }, db);
  expect(await users.distinct('subject')).toEqual(['kept', 'new']);
});

it('consumes browser challenges once and expires setup and rate limits repeated attempts', async () => {
  let time = 1800000000000;
  let proof;
  const auth = nativeAuth(client.db('challenge'), { space: 'preview', key, accounts: { invited: async () => true },
    send: async (to, subject, message) => { proof = message.match(/[0-9]{8}/)[0]; }, now: () => time });
  await auth.prepare();
  const act = (action, flow) => auth.act({ action, email, code: action === 'verify' ? proof : code }, flow, '', 'test');
  const setup = await act('verify', (await act('setup')).flow);
  const { options } = await act('register', setup.flow);
  expect(options.authenticatorSelection.userVerification).toBe('required');
  expect(options.rp.id).toBe('www.william-purnell.com');
  await expect(act('register', setup.flow)).rejects.toThrow();
  const other = await act('verify', (await act('setup')).flow);
  time += 601000;
  await expect(act('otp', other.flow)).rejects.toThrow();

  for (let i = 0; i < 5; i++) {
    await act('setup');
  }
  await expect(act('setup')).rejects.toThrow();
});

it('verifies invited email, requires both factors, rejects replay and respects immediate withdrawal', async () => {
  const db = client.db('verified');
  let time = Date.now();
  let identity;
  const email = 'approved@example.invalid';
  const accounts = {
    invited: async (grant, name) => name === email,
    redeem: async (grant, verified) => {
      identity = { ...verified, active: true, _id: 'client-one' };
    },
    identity: async (issuer, subject) => identity?.subject === subject ? identity : null,
    recordLogin: vi.fn(),
  };
  const send = vi.fn();
  const auth = nativeAuth(db, { key, space: 'live', accounts, send, now: () => time });
  await auth.prepare();
  const act = (input, flow, token) => auth.act(input, flow, token, 'source');
  const setup = { action: 'setup', email, code: 'a'.repeat(22) };
  await expect(act({ ...setup, email: 'other@example.invalid' })).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
  const start = await act(setup);
  const code = send.mock.calls[0][2].match(/[0-9]{8}/)[0];
  expect(send.mock.calls[0][3]).toContain(code);
  expect(send.mock.calls[0][3]).toContain('Confirm your');
  expect(JSON.stringify(start)).not.toContain(code);
  await expect(act({ action: 'otp' }, start.flow)).rejects.toThrow();
  const verified = await act({ action: 'verify', code }, start.flow);
  await expect(act({ action: 'verify', code }, start.flow)).rejects.toThrow();
  const otp = await act({ action: 'otp' }, verified.flow);
  const totp = new TOTP({ secret: otp.secret });
  const password = 'test password for a fictional client';
  const login = { action: 'password', email, password, code: totp.generate({ timestamp: time }) };
  const initial = await act({ ...login, action: 'confirm' }, otp.flow);
  expect((await auth.session(initial.session)).member).toBe('client-one');
  const stored = JSON.stringify(await db.collection('device_live').findOne());
  expect(stored).not.toContain(password);
  expect(stored).not.toContain(otp.secret);
  await expect(act(login)).rejects.toThrow();
  time += 30000;
  login.code = totp.generate({ timestamp: time });
  await expect(act({ ...login, password: password + '?' })).rejects.toThrow();
  await expect(act({ ...login, code: '' })).rejects.toThrow();
  const result = await act(login);
  expect((await auth.session(result.session)).member).toBe('client-one');
  await expect(act(login)).rejects.toThrow();
  const add = await act({ action: 'add' }, '', result.session);
  expect(add.change).toBe('add a passkey');
  expect(add.options).toBeUndefined();
  const addCode = send.mock.calls.at(-1)[2].match(/[0-9]{8}/)[0];
  await expect(act({ action: 'verify-change', code: addCode }, add.flow, initial.session)).rejects.toThrow();
  await expect(act({ action: 'verify-change', code: addCode }, add.flow, result.session)).rejects.toThrow();
  const revoke = await act({ action: 'revoke' }, '', result.session);
  expect((await auth.session(result.session)).member).toBe('client-one');
  const revokeCode = send.mock.calls.at(-1)[2].match(/[0-9]{8}/)[0];
  await act({ action: 'verify-change', code: revokeCode }, revoke.flow, result.session);
  await expect(auth.session(result.session)).rejects.toThrow();
  time += 30000;
  const next = await act({ ...login, code: totp.generate({ timestamp: time }) });
  identity = null;
  await expect(auth.session(next.session)).rejects.toThrow();
});
