// @vitest-environment node
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import * as oidc from 'openid-client';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { createAuth, createAuthIndexes } from './auth';
import { deploymentAuth } from './deployment';
import { databaseFor, initialiseAuth } from './setup';
import { privateRoutes } from './http';
import { googleCheck } from '../../../apps/crm/app/handlers';

const issuer = 'https://issuer.example';
const identityId = 'a'.repeat(32);
const agreementId = 'b'.repeat(32);
const ownerAcr = 'urn:example:passkey';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });

let server;
let client;
let db;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  client = await MongoClient.connect(server.getUri());
  db = client.db('auth_test');
  await createAuthIndexes(db);
}, 120000);

beforeEach(async () => {
  await db.collection('sessions').deleteMany({});
  await db.collection('identities').deleteMany({});
  await db.collection('identities').insertOne({
    _id: identityId,
    issuer,
    subject: 'will',
    active: true,
    version: 1,
  });
});

afterAll(async () => {
  await client?.close();
  await server?.stop();
});

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function provider(app = 'crm', overrides = {}, invalidSignature = false, google = false) {
  const origin = 'https://' + app + '.example';
  const providerIssuer = google ? 'https://accounts.google.com' : issuer;
  const config = new oidc.Configuration({
    issuer: providerIssuer,
    authorization_endpoint: issuer + '/authorize',
    token_endpoint: issuer + '/token',
    jwks_uri: issuer + '/keys',
  }, app, 'test-secret');
  let params;

  config[oidc.customFetch] = async (url, options) => {
    if (String(url) === issuer + '/keys') {
      return Response.json({ keys: [keys.publicKey.export({ format: 'jwk' })] });
    }

    const body = new URLSearchParams(options.body);
    const challenge = createHash('sha256').update(body.get('code_verifier')).digest('base64url');

    if (String(url) !== issuer + '/token' || challenge !== params.get('code_challenge')) {
      throw new Error('Invalid exchange');
    }

    const now = Math.floor(Date.now() / 1000);
    const payload = {
      iss: providerIssuer,
      sub: 'will',
      aud: app,
      iat: now,
      auth_time: now,
      exp: now + 300,
      nonce: params.get('nonce'),
      acr: ownerAcr,
      ...overrides,
    };
    const input = encode({ alg: 'RS256' }) + '.' + encode(payload);
    const signature = sign('sha256', Buffer.from(input), keys.privateKey);

    if (invalidSignature) {
      signature[0] ^= 1;
    }

    return Response.json({
      access_token: 'test-only',
      token_type: 'Bearer',
      id_token: input + '.' + signature.toString('base64url'),
    });
  };

  const auth = createAuth({
    app, db, config, origin, ownerSubject: 'will', ownerAcr: google ? 'google-mfa' : ownerAcr,
  });

  async function begin() {
    const response = await auth.start(new Request(origin + '/auth/start', {
      method: 'POST',
      headers: { origin },
    }));

    params = new URL(response.headers.get('location')).searchParams;
    const url = new URL(params.get('redirect_uri'));
    url.searchParams.set('state', params.get('state'));
    url.searchParams.set('code', 'synthetic');

    return new Request(url, { headers: { cookie: response.headers.get('set-cookie').split(';')[0] } });
  }

  async function login() {
    const result = await auth.finish(await begin());

    expect(result.status).toBe(303);
    expect(result.headers.get('cache-control')).toContain('no-store');

    const session = result.headers.getSetCookie()[1];

    expect(session).toContain('Path=/; Secure; HttpOnly; SameSite=Lax');
    expect(session).not.toContain('Domain=');

    return new Request(origin, { headers: { cookie: session.split(';')[0] } });
  }

  return { auth, begin, login, origin, config, capture: (query) => { params = query; } };
}

it('keeps the hosted check separate and requires signed Google MFA before showing success', async () => {
  const origin = 'https://www.william-purnell.com';
  const valid = {
    email: 'hello@william-purnell.com',
    hd: 'william-purnell.com',
    email_verified: true,
    amr: ['mfa'],
  };

  for (const [change, message] of [
    [{ amr: [] }, 'did not confirm multi-factor'],
    [{ amr: undefined }, 'did not supply'],
    [{ auth_time: undefined }, 'did not supply'],
    [{ hd: 'other.example' }, 'authorised Google Workspace'],
    [{ auth_time: 1 }, 'more recent sign-in'],
    [{ auth_time: 9999999999 }, 'more recent sign-in'],
    [{}, 'MFA verified'],
  ]) {
    const { config, capture } = provider('crm', { ...valid, ...change }, false, true);
    const handle = googleCheck(config, Buffer.alloc(32, 1));
    const start = await handle(new Request(origin + '/auth/start', { method: 'POST', headers: { origin } }));
    const params = new URL(start.headers.get('location')).searchParams;
    capture(params);

    expect(params.get('redirect_uri')).toBe(origin + '/crm/auth/callback');
    expect(params.get('scope')).toBe('openid email');

    const cookie = start.headers.get('set-cookie').split(';')[0];
    const callback = new Request(origin + '/auth/callback?code=test&state=' + params.get('state'), {
      headers: { cookie },
    });
    const result = await handle(callback);
    const verified = Object.keys(change).length === 0;

    expect(result.headers.get('location')).toBe(origin + '/crm' + (verified ? '' : '?check=failed'));

    const headers = { cookie: result.headers.get('set-cookie').split(';')[0] };
    const page = await handle(new Request(origin, { headers }));

    const html = await page.text();

    expect(html.includes('MFA verified')).toBe(verified);
    expect(html).toContain(message);
    expect((await handle(new Request(origin + '/api/clients', { headers }))).status).toBe(404);
    expect(await db.collection('sessions').countDocuments()).toBe(0);
  }
});

it('requires the pinned Workspace account, domain and signed MFA evidence', async () => {
  await db.collection('identities').updateOne({}, { $set: { issuer: 'https://accounts.google.com' } });
  const claims = {
    email: 'hello@william-purnell.com',
    hd: 'william-purnell.com',
    email_verified: true,
    amr: ['mfa'],
  };

  for (const change of [
    { email: 'other@william-purnell.com' }, { hd: undefined }, { email_verified: false },
    { amr: undefined }, { amr: ['pwd'] }, { sub: 'other' }, { auth_time: undefined },
  ]) {
    const { auth, begin } = provider('crm', { ...claims, ...change }, false, true);

    expect((await auth.finish(await begin())).status).toBe(403);
  }

  const { auth, login } = provider('crm', claims, false, true);

  expect(await auth.resolveOwner(await login())).toBe(identityId);
});

it('verifies the owner, stores only a token digest and revokes access on logout', async () => {
  const { auth, login, origin } = provider();
  const request = await login();
  const token = request.headers.get('cookie').split('=')[1];

  expect(await auth.resolveOwner(request)).toBe(identityId);
  expect(JSON.stringify(await db.collection('sessions').findOne())).not.toContain(token);

  const headers = { cookie: request.headers.get('cookie'), origin };
  const response = await auth.logout(new Request(origin + '/auth/logout', { method: 'POST', headers }));

  expect(response.status).toBe(204);
  expect(await auth.resolveOwner(request)).toBeNull();
});

it.each([
  [{ iss: 'https://other.example' }],
  [{ aud: 'portal' }],
  [{ aud: ['crm', 'other'], azp: 'crm' }],
  [{ acr: 'password' }],
  [{ sub: 'other' }],
  [{ auth_time: 1 }],
  [{ exp: 1 }],
  [{ nonce: 'other' }],
  [{}, true],
])('rejects invalid claims or signatures %o %s', async (claims, invalid) => {
  const { auth, begin } = provider('crm', claims, invalid);

  expect((await auth.finish(await begin())).status).toBe(403);
  expect(await db.collection('sessions').countDocuments()).toBe(0);
});

it('requires explicit registration and the configured owner even for valid signed logins', async () => {
  await db.collection('identities').updateOne({}, { $set: { subject: 'another' } });

  for (const sub of ['will', 'another']) {
    const { auth, begin } = provider('crm', { sub });

    expect((await auth.finish(await begin())).status).toBe(403);
  }

  expect(await db.collection('sessions').countDocuments()).toBe(0);
});

it('rejects stale callbacks before database cleanup', async () => {
  const { auth, begin } = provider();
  const request = await begin();
  await db.collection('login_attempts').updateMany({}, { $set: { expiresAt: new Date(0) } });

  expect((await auth.finish(request)).status).toBe(403);
});

it('rejects missing owner policy, insecure endpoints and mixed deployment settings', () => {
  const env = {
    CRM_OIDC_ISSUER: issuer,
    CRM_OIDC_AUTHORIZATION_ENDPOINT: issuer + '/authorize',
    CRM_OIDC_TOKEN_ENDPOINT: issuer + '/token',
    CRM_OIDC_JWKS_URI: issuer + '/keys',
    CRM_OIDC_CLIENT_ID: 'crm',
    CRM_OIDC_CLIENT_SECRET: 'synthetic',
    CRM_OIDC_ORIGIN: 'https://crm.example',
    CRM_OIDC_OWNER_SUBJECT: 'will',
    CRM_OIDC_OWNER_ACR: ownerAcr,
  };

  expect(deploymentAuth('crm', db, env).resolveOwner).toBeTypeOf('function');
  expect(() => deploymentAuth('portal', db, env)).toThrow();
  expect(() => deploymentAuth('crm', db, { ...env, CRM_OIDC_OWNER_ACR: '' })).toThrow();
  expect(() => deploymentAuth('crm', db, { ...env, CRM_OIDC_JWKS_URI: 'http://issuer.example' })).toThrow();
});

it('keeps owner access disabled across repeated provisioning runs', async () => {
  const env = {
    CRM_OIDC_ISSUER: issuer,
    CRM_OIDC_AUTHORIZATION_ENDPOINT: issuer + '/authorize',
    CRM_OIDC_TOKEN_ENDPOINT: issuer + '/token',
    CRM_OIDC_JWKS_URI: issuer + '/keys',
    CRM_OIDC_CLIENT_ID: 'crm',
    CRM_OIDC_CLIENT_SECRET: 'synthetic',
    CRM_OIDC_ORIGIN: 'https://crm.example',
    CRM_OIDC_OWNER_SUBJECT: 'new-owner',
    CRM_OIDC_OWNER_ACR: ownerAcr,
  };
  const identities = db.collection('identities');
  const selector = { issuer, subject: 'new-owner' };

  await initialiseAuth('crm', db, env);
  await identities.updateOne(selector, { $set: { active: false, version: 2 } });
  await initialiseAuth('crm', db, env);

  expect(await identities.countDocuments(selector)).toBe(1);
  expect(await identities.findOne(selector)).toMatchObject({ active: false, version: 2 });
});

it('fails closed before setup and refuses a different deployment host', async () => {
  const request = new Request('https://crm.example/');
  const unavailable = await privateRoutes('crm', {})(request);

  expect(unavailable.status).toBe(503);
  expect(unavailable.headers.get('cache-control')).toContain('no-store');
  expect(await unavailable.text()).not.toContain('<form');
  expect((await privateRoutes('crm', { CRM_OIDC_ORIGIN: 'https://other.example' })(request)).status).toBe(403);
});

it('refuses environment mixups and duplicate migration credentials', () => {
  const env = {
    CRM_AUTH_DB: 'crm_auth_production',
    CRM_AUTH_URI: 'mongodb+srv://example.invalid',
    CRM_AUTH_MIGRATION_URI: 'mongodb+srv://example.invalid',
  };

  expect(() => databaseFor('crm', { ...env, VERCEL_ENV: 'preview' })).toThrow();
  expect(() => databaseFor('crm', env, true)).toThrow();
  expect(() => databaseFor('crm', { ...env, CRM_AUTH_DB: 'booking' })).toThrow();
});

it('binds callbacks to the initiating browser and consumes the challenge once', async () => {
  const { auth, begin } = provider();
  const callback = await begin();
  const wrong = new URL(callback.url);
  wrong.searchParams.set('state', 'unrelated');

  expect((await auth.finish(new Request(callback.url))).status).toBe(403);
  expect((await auth.finish(new Request(wrong, { headers: callback.headers }))).status).toBe(403);

  const results = await Promise.all([auth.finish(callback), auth.finish(callback)]);

  expect(results.map((result) => result.status).sort()).toEqual([303, 403]);
});

it('denies cross-origin changes and duplicate session cookies', async () => {
  const { auth, login, origin } = provider();
  const request = await login();
  const cookie = request.headers.get('cookie');
  const cross = new Request(origin, { method: 'POST', headers: { origin: 'https://other.example', cookie } });

  expect((await auth.start(cross)).status).toBe(403);
  expect((await auth.logout(cross)).status).toBe(403);
  request.headers.set('cookie', cookie + '; ' + cookie);
  expect(await auth.resolveOwner(request)).toBeNull();
});

it.each([
  ['sessions', { lastSeen: new Date(0) }],
  ['sessions', { expiresAt: new Date(0) }],
  ['identities', { version: 2 }],
  ['identities', { active: false }],
])('enforces expiry and revocation in %s %o', async (collection, change) => {
  const { auth, login } = provider();
  const request = await login();
  await db.collection(collection).updateOne({}, { $set: change });

  expect(await auth.resolveOwner(request)).toBeNull();
});

it('requires both a portal session and membership and rejects a renamed owner cookie', async () => {
  const owner = await provider().login();
  const { auth, login, origin } = provider('portal');
  const request = await login();

  expect(auth.resolveOwner).toBeUndefined();
  expect(await auth.readOverview(request, db, agreementId)).toBeNull();

  await db.collection('portal_memberships').insertOne({
    identityId,
    agreementId,
    companyId: 'c'.repeat(32),
    depositVerified: true,
    status: 'active',
    serviceEndsAt: null,
  });

  expect(await auth.readOverview(request, db, agreementId)).toEqual({
    documentsOnly: false,
    documents: [],
    milestones: [],
  });

  const cookie = owner.headers.get('cookie').replace('crm-session', 'portal-session');

  expect(await auth.readOverview(new Request(origin, { headers: { cookie } }), db, agreementId)).toBeNull();
});
