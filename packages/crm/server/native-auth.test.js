// @vitest-environment node
import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { TOTP } from 'otpauth';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { cleanupDevices, nativeAuth, nativeIssuer } from './native-auth.js';
import { digest } from './commercial.js';
import { nativePilot, nativeLive, deviceRequest, testAccounts } from '../../../apps/crm/app/portal/device/handler.js';

const key = 'a'.repeat(64);
const env = { PORTAL_NATIVE_KEY: key, PORTAL_TEST_PIN: 'b'.repeat(64), PORTAL_CEDAR_PIN: 'c'.repeat(64),
  VERCEL_ENV: 'production', PORTAL_TEST_SIGNIN: 'enabled', PORTAL_PILOT_ENABLED: 'false' };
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

it('isolates pilot pins and rejects cross-site form submissions', async () => {
  expect(nativePilot(env)).toBe(true);
  expect(nativeLive(env)).toBe(false);
  expect(nativePilot({ ...env, PORTAL_LIVE: 'enabled' })).toBe(false);
  expect(nativePilot({ ...env, PORTAL_NATIVE_KEY: '' })).toBe(false);
  const accounts = testAccounts(env);
  expect((await accounts.identity(nativeIssuer, accounts.subject('cedar')))._id).toBe('cedar');
  expect(await accounts.identity('other', accounts.subject('north'))).toBeNull();
  expect(await testAccounts({ ...env, PORTAL_TEST_PIN: key }).identity(nativeIssuer, accounts.subject('north'))).toBeNull();

  const act = vi.fn();
  await expect(deviceRequest(new Request(nativeIssuer, { method: 'POST', body: '{}',
    headers: { 'content-type': 'application/json', origin: 'https://example.com' } }), { auth: { act } })).rejects.toThrow();
  expect(act).not.toHaveBeenCalled();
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
  const auth = nativeAuth(client.db('challenge'), { space: 'pilot', accounts: testAccounts(env), key,
    bootstrap: async () => 'north', now: () => time });
  await auth.prepare();
  const act = (action, flow) => auth.act({ action }, flow, '', 'test');
  const setup = await act('setup');
  const { options } = await act('register', setup.flow);
  expect(options.authenticatorSelection.userVerification).toBe('required');
  expect(options.rp.id).toBe('www.william-purnell.com');
  await expect(act('register', setup.flow)).rejects.toThrow();
  const other = await act('setup');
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
  expect(JSON.stringify(start)).not.toContain(code);
  await expect(act({ action: 'otp' }, start.flow)).rejects.toThrow();
  const verified = await act({ action: 'verify', code }, start.flow);
  await expect(act({ action: 'verify', code }, start.flow)).rejects.toThrow();
  const otp = await act({ action: 'otp' }, verified.flow);
  const totp = new TOTP({ secret: otp.secret });
  const password = 'test password for a fictional client';
  const login = { action: 'password', email, password, code: totp.generate({ timestamp: time }) };
  expect(await act({ ...login, action: 'confirm' }, otp.flow)).toEqual({ enrolled: true });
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
  await act({ action: 'revoke' }, '', result.session);
  await expect(auth.session(result.session)).rejects.toThrow();
  time += 30000;
  const next = await act({ ...login, code: totp.generate({ timestamp: time }) });
  identity = null;
  await expect(auth.session(next.session)).rejects.toThrow();
});
