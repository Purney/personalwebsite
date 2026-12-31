// @vitest-environment node
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import * as oidc from 'openid-client';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { createAuth, createAuthIndexes } from './auth';
import { deploymentAuth } from './deployment';
import { databaseFor, initialiseAuth } from './setup';
import { privateRoutes } from './http';
import { googleCheck } from '../../../apps/crm/app/handlers';
import { ownerRoutes } from '../../../apps/crm/app/workspace';
import { invitationRedeemer, ownerInvitations, ownerWithdrawal, reverseDeposit, suspendForRecovery } from './invitations';
import { createPortalIndexes } from './portal-indexes';

const issuer = 'https://issuer.example';
const identityId = 'a'.repeat(32);
const agreementId = 'b'.repeat(32);
const ownerAcr = 'urn:example:passkey';
const email = 'architect@example.com';
const grantId = 'd'.repeat(32);
const companyId = 'c'.repeat(32);
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });

let server;
let client;
let db;
let portal;

beforeAll(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  client = await MongoClient.connect(server.getUri());
  db = client.db('auth_test');
  await createAuthIndexes(db);
  portal = client.db('portal_test');
  await createPortalIndexes(portal);
}, 120000);

beforeEach(async () => {
  await portal.collection('portal_memberships').deleteMany({});
  await portal.collection('portal_eligibility').deleteMany({});
  await db.collection('login_limits').deleteMany({});
  await db.collection('sessions').deleteMany({});
  await db.collection('identities').deleteMany({});
  await db.collection('identities').insertOne({
    _id: identityId,
    issuer,
    subject: 'will',
    email,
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

function provider(app = 'crm', overrides = {}, invalidSignature = false, google = false, redeem, portalAcr = ownerAcr) {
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
      email,
      email_verified: true,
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
    app, db, config, origin,
    ownerSubject: google ? createHash('sha256').update(providerIssuer + '\nwill').digest('hex') : 'will',
    ownerAcr: google ? 'google-mfa' : ownerAcr,
    portalAcr, redeem,
  });

  async function begin(invite, method) {
    const response = await auth.start(new Request(origin + '/auth/start', {
      method: 'POST',
      headers: { origin },
    }), invite, method);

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
    [{ amr: ['swk'] }, 'key sign-in without confirming MFA'],
    [{ amr: ['pwd'] }, 'password without confirming MFA'],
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
    expect(html.includes(createHash('sha256').update('https://accounts.google.com\nwill').digest('hex'))).toBe(verified);
    expect(html).toContain(message);
    expect((await handle(new Request(origin + '/api/clients', { headers }))).status).toBe(404);
    expect(await db.collection('sessions').countDocuments()).toBe(0);
  }
});

it('requests the Google chooser and rejects stale tokens or missing MFA with safe retry hints', async () => {
  const claims = { hd: 'william-purnell.com', email: 'hello@william-purnell.com', amr: ['mfa'] };
  const now = Math.floor(Date.now() / 1000);

  for (const [change, reason] of [
    [{ auth_time: now - 700, iat: now - 600 }, 'age'],
    [{ auth_time: now - 700, iat: now - 120 }, 'age'],
    [{ auth_time: 0 }, 'signals'],
    [{ auth_time: now - 700, amr: ['pwd'] }, 'mfa'],
    [{ auth_time: now + 60 }, 'age'],
    [{ amr: ['pwd'] }, 'mfa'],
    [{ amr: undefined }, 'signals'],
    [{ email: 'other@example.com' }, 'account'],
  ]) {
    const { auth, begin, origin } = provider('crm', { ...claims, ...change }, false, true);
    const start = await auth.start(new Request(origin + '/crm/auth/start', { method: 'POST', headers: { origin } }));
    const params = new URL(start.headers.get('location')).searchParams;

    expect(params.get('prompt')).toBe('select_account');
    expect(params.has('max_age')).toBe(false);

    const result = await auth.finish(await begin());
    expect(result.status).toBe(403);
    expect(result.headers.get('X-CRM-Signin')).toBe(reason);
    expect(result.headers.get('set-cookie')).toContain('Max-Age=0');
  }

  expect(await db.collection('sessions').countDocuments()).toBe(0);
});

it('removes callback parameters from the address bar on rejection without reflecting arbitrary text', async () => {
  const auth = {
    finish: async () => new Response(null, {
      status: 403, headers: { 'X-CRM-Signin': 'age', 'Set-Cookie': 'test=; Max-Age=0' },
    }),
    resolveOwner: async () => null,
  };
  const handle = ownerRoutes(auth, () => { throw new Error('Unexpected connection'); });
  const home = 'https://www.william-purnell.com/crm';
  const result = await handle(new Request(home + '/auth/callback?code=synthetic&state=private'));

  expect(result.status).toBe(303);
  expect(result.headers.get('location')).toBe(home + '?signin=age');
  expect(result.headers.get('referrer-policy')).toBe('no-referrer');
  expect(result.headers.get('set-cookie')).toContain('Max-Age=0');
  expect(await (await handle(new Request(home + '?signin=age'))).text()).toContain('Start again in this tab');
  expect(await (await handle(new Request(home + '?signin=untrusted'))).text()).not.toContain('untrusted');
});

it('requires the pinned Workspace account, domain and signed MFA evidence', async () => {
  const googleIssuer = 'https://accounts.google.com';
  const subject = createHash('sha256').update(googleIssuer + '\nwill').digest('hex');
  await db.collection('identities').updateOne({}, { $set: { issuer: googleIssuer, subject } });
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

  for (const age of [0, 700, 7 * 86400]) {
    const { auth, login } = provider('crm', {
      ...claims, auth_time: Math.floor(Date.now() / 1000) - age,
    }, false, true);

    expect(await auth.resolveOwner(await login())).toBe(identityId);
  }
});

async function googleOwner(amr, age = 0) {
  const googleIssuer = 'https://accounts.google.com';
  const subject = createHash('sha256').update(googleIssuer + '\nwill').digest('hex');
  await db.collection('identities').updateOne({}, { $set: { issuer: googleIssuer, subject } });

  return provider('crm', {
    email: 'hello@william-purnell.com', hd: 'william-purnell.com', amr,
    auth_time: Math.floor(Date.now() / 1000) - age,
  }, false, true);
}

it('restricts owner enrolment to fresh Google MFA and consumes fallback attempts once', async () => {
  const { auth, login, origin } = await googleOwner(['mfa']);
  const fresh = await login();
  const stale = await (await googleOwner(['mfa'], 360)).login();

  expect(await auth.recentOwner(stale)).toBeNull();
  expect(await auth.recentOwner(fresh)).toBe(identityId);
  expect(await auth.keys.view(stale, 'manage')).toBeNull();
  expect((await auth.keys.view(fresh, 'manage')).mode).toBe('register');
  expect(await auth.keys.view(new Request(origin), 'verify')).toBeNull();

  const pending = await googleOwner(['pwd']);
  const user = await db.collection('identities').findOne({});
  await db.collection('login_limits').insertOne({
    _id: 'owner-key:' + user.subject + ':1', app: 'crm', origin, audience: 'crm', issuer: user.issuer,
    identityId, version: 1, key: 'test', id: 'AQID',
  });

  const start = async () => {
    const result = await pending.auth.finish(await pending.begin());
    expect(result.headers.get('location')).toBe(origin + '/crm?security=verify');
    const cookie = result.headers.getSetCookie()[1].split(';')[0];
    return new Request(origin, { headers: { cookie } });
  };
  const step = await start();
  const post = (from) => new Request(origin, {
    method: 'POST', headers: { origin: from, cookie: step.headers.get('cookie'), 'content-type': 'application/json' },
    body: JSON.stringify({ id: 'wrong' }),
  });

  expect(await auth.resolveOwner(step)).toBeNull();
  expect(await auth.keys.view(step, 'manage')).toBeNull();
  expect((await auth.keys.submit(post('https://other.example'), 'verify')).status).toBe(403);
  expect((await auth.keys.view(step, 'verify')).options.userVerification).toBe('required');
  expect((await auth.keys.submit(post(origin), 'verify')).status).toBe(403);
  expect(await auth.keys.view(step, 'verify')).toBeNull();

  const expired = await start();
  await db.collection('login_attempts').updateMany({ keys: 'test' }, { $set: { expiresAt: new Date(0) } });
  expect(await auth.keys.view(expired, 'verify')).toBeNull();
  expect(await db.collection('sessions').countDocuments()).toBe(2);
});

it('keeps direct challenges private, short-lived, origin checked and independent of Google', async () => {
  const { auth, origin } = await googleOwner(['pwd']);
  const start = (from) => auth.keys.direct(new Request(origin, {
    method: 'POST', headers: { origin: from, 'content-type': 'application/json' },
  }));
  expect((await start('https://other.example')).status).toBe(403);
  const challenge = await start(origin);
  const options = await challenge.json();
  expect(options.userVerification).toBe('required');
  expect(options.allowCredentials || []).toEqual([]);
  expect(challenge.headers.get('cache-control')).toContain('no-store');
  const cookie = challenge.headers.getSetCookie()[0].split(';')[0];
  const request = new Request(origin, { headers: { cookie } });
  expect(await auth.resolveOwner(request)).toBeNull();
  expect(await auth.keys.view(request, 'manage')).toBeNull();
  await db.collection('login_attempts').updateMany({ direct: true }, { $set: { expiresAt: new Date(0) } });
  expect(await auth.keys.view(request, 'verify')).toBeNull();
  expect(await db.collection('sessions').countDocuments()).toBe(0);
});

it('limits desktop setup to a verified owner and isolated, unexpired registration challenge', async () => {
  const { auth, begin, origin } = await googleOwner(['swk']);
  const invalid = provider('crm', {
    email: 'hello@william-purnell.com', hd: 'william-purnell.com', amr: ['pwd'], sub: 'other',
  }, false, true);
  expect((await invalid.auth.finish(await invalid.begin(undefined, 'desktop-setup'))).status).toBe(403);
  const result = await auth.finish(await begin(undefined, 'desktop-setup'));
  expect(result.headers.get('location')).toBe(origin + '/crm?security=setup');
  const cookie = result.headers.getSetCookie()[1].split(';')[0];
  const request = new Request(origin, { headers: { cookie } });
  expect(await auth.resolveOwner(request)).toBeNull();
  expect(await auth.keys.view(request, 'verify')).toBeNull();
  expect(await auth.keys.view(request, 'manage')).toBeNull();
  expect((await auth.keys.view(request, 'setup')).options.authenticatorSelection.userVerification).toBe('required');
  await db.collection('login_attempts').updateMany({ setup: true }, { $set: { expiresAt: new Date(0) } });
  expect(await auth.keys.view(request, 'setup')).toBeNull();
  expect(await db.collection('sessions').countDocuments()).toBe(0);
});

it.runIf(process.env.CRM_BROWSER_TEST === 'true').each(['google', 'desktop'])('registers through %s and revokes independent owner passkeys with device verification', async (method) => {
  const { chromium } = await import('@playwright/test');
  const { auth, login, origin } = await googleOwner(['mfa']);
  const { ownerKeyPage } = await import('../../../apps/crm/app/owner-key.js');
  const desktop = method === 'desktop';
  const firstLogin = await googleOwner(['pwd']);
  const setup = desktop && await firstLogin.auth.finish(await firstLogin.begin(undefined, 'desktop-setup'));
  const fresh = desktop ? new Request(origin, { headers: { cookie: setup.headers.getSetCookie()[1].split(';')[0] } }) : await login();
  const browser = await chromium.launch({ channel: 'chrome' });

  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    const addDevice = () => cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
      protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
      isUserVerified: true, automaticPresenceSimulation: true,
    } });

    const first = await addDevice();
    let current = fresh;
    let direct = false;
    let signedIn;
    let replay;
    await page.route('**/*', async (route) => {
      const source = route.request();
      const url = new URL(source.url());

      if (url.origin !== origin || url.pathname !== '/crm') {
        return route.abort();
      }

      const mode = url.searchParams.get('security');

      if (!mode && !direct) {
        return route.fulfill({ body: 'Returned to CRM' });
      }

      if (source.method() === 'GET') {
        const view = mode ? await auth.keys.view(current, mode) : { mode: 'direct', message: 'Use Windows Hello' };
        const pageResponse = await ownerKeyPage(view);
        return route.fulfill({ headers: Object.fromEntries(pageResponse.headers), body: await pageResponse.text() });
      }

      const request = new Request(url, {
        method: 'POST', headers: { ...await source.allHeaders(), cookie: current.headers.get('cookie') },
        body: source.postData(),
      });

      if (mode === 'signin') {
        const start = await auth.keys.direct(request);
        current = new Request(origin, { headers: { cookie: start.headers.getSetCookie()[0].split(';')[0] } });
        return route.fulfill({ json: await start.json() });
      }

      replay = request.clone();
      const result = await auth.keys.submit(request, mode);

      if (mode === 'setup') {
        return route.fulfill({ status: result.status, body: await result.text() });
      }

      if (mode === 'verify' && result.status === 204) {
        direct = false;
        signedIn = new Request(origin, { headers: { cookie: result.headers.getSetCookie()[1].split(';')[0] } });
      }

      return route.fulfill({ status: result.status });
    });

    await page.goto(desktop ? setup.headers.get('location') : origin + '/crm?security=manage');
    await page.getByText('Create owner passkey').click();

    if (desktop) {
      const { approveFirstOwner } = await import('../../../scripts/approve-first-owner.mjs');
      await page.locator('#reference').waitFor();
      const reference = await page.locator('#reference').textContent();
      expect(reference).toMatch(/^[a-f0-9]{32}$/);
      expect((await auth.keys.submit(replay, 'setup')).status).toBe(403);
      expect(await auth.keys.registered()).toBe(false);
      const { subject, issuer } = await db.collection('identities').findOne({});
      const context = { issuer, audience: 'crm', origin, app: 'crm' };
      const approve = (code) => approveFirstOwner(db, context, subject, code);
      await expect(approve('a'.repeat(32))).rejects.toThrow();
      await expect(approveFirstOwner(db, { ...context, audience: 'different' }, subject, reference)).rejects.toThrow();
      expect(await auth.keys.registered()).toBe(false);
      const approvals = await Promise.allSettled([approve(reference), approve(reference)]);
      expect(approvals.filter((item) => item.status === 'fulfilled')).toHaveLength(1);
      expect(await auth.keys.registered()).toBe(true);
      expect(await db.collection('sessions').countDocuments()).toBe(0);
      expect(await auth.keys.setup(fresh, null)).toBeNull();
    } else {
      await page.getByText(/Owner passkey saved/).waitFor();
      expect((await auth.keys.submit(replay, 'manage')).status).toBe(403);
    }

    const fallback = await googleOwner(['pwd']);
    const result = await fallback.auth.finish(await fallback.begin());
    current = new Request(origin, { headers: { cookie: result.headers.getSetCookie()[1].split(';')[0] } });
    await page.goto(result.headers.get('location'));
    await page.getByText('Verify with owner passkey').click();
    await page.waitForURL(origin + '/crm');
    expect(await auth.resolveOwner(signedIn)).toBe(identityId);
    expect(await auth.recentOwner(signedIn)).toBe(identityId);
    expect(await auth.keys.begin(signedIn, null, 'https://example.invalid')).toBeNull();
    const billing = await auth.keys.begin(signedIn, null, 'report=payments');
    const challenge = billing.headers.getSetCookie()[0].split(';')[0];
    current = new Request(origin, { headers: { cookie: signedIn.headers.get('cookie') + '; ' + challenge } });
    await page.goto(billing.headers.get('location'));
    await page.getByText('Verify with owner passkey').click();
    await page.waitForURL(origin + '/crm?report=payments');
    expect(await auth.recentOwner(signedIn)).toBe(identityId);
    expect((await auth.keys.view(signedIn, 'manage')).list[0].current).toBe(true);
    expect((await auth.keys.submit(replay, 'verify')).status).toBe(403);

    const firstSession = signedIn;
    await cdp.send('WebAuthn.removeVirtualAuthenticator', first);
    const second = await addDevice();
    current = signedIn;
    await page.goto(origin + '/crm?security=manage');
    await page.locator('#label').fill('Phone');
    await page.getByText('Create owner passkey').click();
    await page.getByText(/Owner passkey saved/).waitFor();
    expect((await auth.keys.view(current, 'manage')).list).toHaveLength(2);

    const signIn = async () => {
      direct = true;
      current = new Request(origin);
      await page.goto(origin + '/crm');
      await page.getByText('Sign in with passkey').click();
      await page.getByText('Returned to CRM').waitFor();
      expect(await auth.recentOwner(signedIn)).toBe(identityId);
    };

    await signIn();
    expect((await auth.keys.submit(replay, 'verify')).status).toBe(403);
    const phoneSession = signedIn;
    current = phoneSession;
    await page.goto(origin + '/crm?security=manage');
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: /Remove (First )?owner passkey/i }).click();
    await page.getByText('Owner passkey removed.').waitFor();
    expect(await auth.resolveOwner(firstSession)).toBeNull();
    expect(await auth.resolveOwner(phoneSession)).toBe(identityId);
    expect((await auth.keys.view(phoneSession, 'manage')).list).toMatchObject([{ label: 'Phone', current: true }]);
    await signIn();

    await cdp.send('WebAuthn.setUserVerified', { ...second, isUserVerified: false });
    const start = await auth.keys.direct(new Request(origin, {
      method: 'POST', headers: { origin, 'content-type': 'application/json' },
    }));
    const options = await start.json();
    const cookie = start.headers.getSetCookie()[0].split(';')[0];
    const unverified = await page.evaluate(async (challenge) => {
      const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(challenge);
      publicKey.userVerification = 'discouraged';
      const credential = await navigator.credentials.get({ publicKey });
      return credential.toJSON();
    }, options);
    const attempt = new Request(origin, {
      method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' },
      body: JSON.stringify(unverified),
    });
    expect((await auth.keys.submit(attempt, 'verify')).status).toBe(403);
    await db.collection('login_limits').deleteMany({ identityId });
    expect((await firstLogin.auth.finish(await firstLogin.begin(undefined, 'desktop-setup'))).status).toBe(403);
  } finally {
    await browser.close();
  }
}, 30000);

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

it('requires a configured passkey policy before offering portal sign-in', async () => {
  const origin = 'https://portal.example';
  const env = {
    PORTAL_AUTH_DB: 'portal_auth_preview',
    PORTAL_AUTH_URI: 'mongodb+srv://test.example.invalid',
    PORTAL_OIDC_ORIGIN: origin,
    PORTAL_OIDC_ISSUER: issuer,
    PORTAL_OIDC_AUTHORIZATION_ENDPOINT: issuer + '/authorize',
    PORTAL_OIDC_TOKEN_ENDPOINT: issuer + '/token',
    PORTAL_OIDC_JWKS_URI: issuer + '/keys',
    PORTAL_OIDC_CLIENT_ID: 'portal',
    PORTAL_OIDC_CLIENT_SECRET: 'synthetic',
  };
  const request = new Request(origin + '/portal');

  expect((await privateRoutes('portal', env)(request)).status).toBe(503);

  const ready = privateRoutes('portal', { ...env, PORTAL_OIDC_PASSKEY_ACR: ownerAcr });
  const page = await ready(request);

  expect(page.status).toBe(200);
  const html = await page.text();
  expect(html).toContain('Continue with a passkey');
  expect(html).toContain('action="/portal/auth/start"');
  expect((await ready(new Request(origin + '/auth/start'))).status).toBe(404);
  expect((await ready(new Request(origin + '/portal-other'))).status).toBe(404);
  expect((await ready(new Request('https://other.example/portal'))).status).toBe(403);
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

it('never resumes a rejected session when the same account is re-enabled', async () => {
  const { auth, login } = provider();
  const request = await login();
  const id = await auth.resolveOwner(request);
  expect(id).toBeTruthy();

  await db.collection('identities').updateOne({ _id: id }, { $set: { active: false } });
  expect(await auth.resolveOwner(request)).toBeNull();
  await db.collection('identities').updateOne({ _id: id }, { $set: { active: true } });
  expect(await auth.resolveOwner(request)).toBeNull();
  expect(await db.collection('sessions').countDocuments({ identityId: id })).toBe(0);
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

async function invitationFixture() {
  const owner = provider();
  const session = await owner.login();
  const request = new Request(owner.origin + '/crm/invite', {
    method: 'POST',
    headers: { origin: owner.origin, cookie: session.headers.get('cookie') },
  });
  const issue = ownerInvitations(portal, owner.auth, owner.origin);
  const withdraw = ownerWithdrawal(portal, owner.auth, owner.origin);
  const redeem = invitationRedeemer(db, portal);
  const grants = portal.collection('portal_eligibility');
  await grants.insertOne({
    _id: grantId, agreementId, companyId, email, status: 'eligible',
    serviceEndsAt: null, depositVerified: true,
  });

  return {
    grants,
    issue: (req = request) => issue(req, grantId),
    withdraw: (id, req = request) => withdraw(req, grantId, id),
    visitor: (changes = {}, policy) => provider('portal', { sub: 'client', ...changes }, false, false, redeem, policy),
  };
}

it('requires a signed-in owner and payment before issuing a recipient-bound invitation', async () => {
  const { issue, grants } = await invitationFixture();
  const origin = 'https://crm.example';

  expect(await issue(new Request(origin, { method: 'POST', headers: { origin } }))).toBeNull();
  expect(await issue(new Request(origin))).toBeNull();
  await grants.updateOne({}, { $set: { depositVerified: false } });
  expect(await issue()).toBeNull();
  expect((await grants.findOne()).invite).toBeUndefined();
});

it('withdraws only the selected pending invitation, even during passkey login', async () => {
  const { grants, issue, withdraw, visitor } = await invitationFixture();
  const end = new Date(Date.now() + 600000);
  await grants.updateOne({}, { $set: { serviceEndsAt: end } });
  const old = await issue();
  const current = await issue();
  expect(current.expiresAt).toEqual(end);
  expect(await withdraw(old.invitationId)).toBe(false);

  const guest = visitor();
  const callback = await guest.begin(current.token);
  const origin = 'https://crm.example';
  expect(await withdraw(current.invitationId, new Request(origin, { method: 'POST', headers: { origin } }))).toBe(false);
  expect(await withdraw(current.invitationId)).toBe(true);
  expect(await withdraw(current.invitationId)).toBe(false);
  const { invite } = await grants.findOne();
  expect(invite.digest).toBeUndefined();
  expect(invite.withdrawnBy).toBe(identityId);
  expect((await guest.auth.finish(callback)).status).toBe(403);
  expect(await portal.collection('portal_memberships').countDocuments()).toBe(0);

  const replacement = await issue();
  expect((await guest.auth.finish(await guest.begin(replacement.token))).status).toBe(303);
  expect(await withdraw(replacement.invitationId)).toBe(false);
});

it('requires verified work email and passkey evidence before activating or resuming access', async () => {
  const { issue, visitor, grants } = await invitationFixture();
  const { token, recipient } = await issue();

  expect(recipient).toBe(email);
  expect(JSON.stringify(await grants.findOne())).not.toContain(token);

  for (const change of [{ email: 'wrong@example.com' }, { email_verified: false }, { acr: 'password' },
    { auth_time: undefined }, { auth_time: 1 }, { auth_time: 9999999999 }]) {
    const guest = visitor(change);

    expect((await guest.auth.finish(await guest.begin(token))).status).toBe(403);
  }

  expect(await portal.collection('portal_memberships').countDocuments()).toBe(0);
  expect(await db.collection('identities').countDocuments({ subject: 'client' })).toBe(0);

  const guest = visitor();
  expect((await guest.auth.finish(await guest.begin(token))).status).toBe(303);
  const returning = await guest.login();
  expect(await guest.auth.readOverview(returning, portal, agreementId)).toMatchObject({ documentsOnly: false });
  expect(await guest.auth.readOverview(returning, portal, companyId)).toBeNull();

  for (const change of [{ sub: 'replacement' }, { email: 'wrong@example.com' }, { acr: 'recovery' }]) {
    const untrusted = visitor(change);

    expect((await untrusted.auth.finish(await untrusted.begin())).status).toBe(403);
  }

  await portal.collection('portal_memberships').updateOne({}, { $set: { status: 'revoked' } });
  expect(await guest.auth.readOverview(returning, portal, agreementId)).toBeNull();
  expect((await guest.auth.finish(await guest.begin(token))).status).toBe(403);
});

it.each([
  { depositVerified: false },
  { 'invite.expiresAt': new Date(0) },
  { companyId: identityId },
  { agreementId: identityId },
  { status: 'revoked' },
  { serviceEndsAt: new Date(0) },
])('rechecks changed eligibility at redemption %o', async (change) => {
  const { issue, visitor, grants } = await invitationFixture();
  const { token } = await issue();
  const guest = visitor();
  const callback = await guest.begin(token);
  await grants.updateOne({}, { $set: change });

  expect((await guest.auth.finish(callback)).status).toBe(403);
  expect(await portal.collection('portal_memberships').countDocuments()).toBe(0);
  expect(await db.collection('identities').countDocuments({ subject: 'client' })).toBe(0);
});

it('invalidates replaced invitations and activates only one concurrent redemption', async () => {
  const { issue, visitor } = await invitationFixture();
  const old = await issue();
  const { token } = await issue();
  const first = visitor();
  const second = visitor();

  expect((await first.auth.finish(await first.begin(old.token))).status).toBe(403);
  const callbacks = await Promise.all([first.begin(token), second.begin(token)]);
  const results = await Promise.all([first.auth.finish(callbacks[0]), second.auth.finish(callbacks[1])]);

  expect(results.map((result) => result.status).sort()).toEqual([303, 403]);
  expect(await portal.collection('portal_memberships').countDocuments()).toBe(1);
  expect(await issue()).toBeNull();
});

it('withdraws access only for the reversed agreement, including existing sessions', async () => {
  const { issue, visitor } = await invitationFixture();
  const { token } = await issue();
  const guest = visitor();
  await guest.auth.finish(await guest.begin(token));
  const request = await guest.login();
  const membership = await portal.collection('portal_memberships').findOne();
  const other = 'e'.repeat(32);
  await portal.collection('portal_memberships').insertOne({ ...membership, _id: other, agreementId: other });

  expect(await reverseDeposit(portal, companyId, agreementId)).toBe(true);
  expect(await guest.auth.readOverview(request, portal, agreementId)).toBeNull();
  expect(await guest.auth.readOverview(request, portal, other)).toMatchObject({ documentsOnly: false });
  expect(await issue()).toBeNull();
});

it('suspends every client session during verified recovery without transferring membership', async () => {
  const { issue, visitor } = await invitationFixture();
  const { token } = await issue();
  const guest = visitor();
  await guest.auth.finish(await guest.begin(token));
  const request = await guest.login();
  const user = await db.collection('identities').findOne({ subject: 'client' });

  expect(await guest.auth.signedIn(request)).toBe(true);
  expect(await suspendForRecovery(db, user._id)).toBe(true);
  expect(await guest.auth.signedIn(request)).toBe(false);
  expect(await db.collection('sessions').countDocuments({ identityId: user._id })).toBe(0);
  expect((await guest.auth.finish(await guest.begin())).status).toBe(403);

  const replacement = visitor({ sub: 'different' });
  expect((await replacement.auth.finish(await replacement.begin())).status).toBe(403);
});

it('requires both a portal session and membership and rejects a renamed owner cookie', async () => {
  const owner = await provider().login();
  const { auth, login, origin } = provider('portal');
  const request = await login();

  expect(auth.resolveOwner).toBeUndefined();
  expect(await auth.agreements(request, db)).toEqual([]);
  expect(await auth.readOverview(request, db, agreementId)).toBeNull();

  await db.collection('portal_memberships').insertOne({
    identityId,
    agreementId,
    companyId: 'c'.repeat(32),
    depositVerified: true,
    status: 'active',
    serviceEndsAt: null,
  });

  expect(await auth.agreements(request, db)).toEqual([agreementId]);
  expect(await auth.readOverview(request, db, agreementId)).toEqual({
    documentsOnly: false,
    documents: [],
    milestones: [],
    inputs: [],
    tickets: [],
  });

  const cookie = owner.headers.get('cookie').replace('crm-session', 'portal-session');

  expect(await auth.readOverview(new Request(origin, { headers: { cookie } }), db, agreementId)).toBeNull();
});
