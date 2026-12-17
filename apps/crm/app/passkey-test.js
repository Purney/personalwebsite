import { createHash, randomBytes } from 'node:crypto';
import { deploymentAuth } from '../../../packages/crm/server/deployment.js';
import { databaseFor } from '../../../packages/crm/server/setup.js';
import { ownerPage } from './dashboard.js';

const origin = 'https://www.william-purnell.com';
const path = '/crm/auth/passkey';
const issuer = 'https://dev-vuyze785gwn4gtrj.eu.auth0.com/';
const resultCookie = '__Host-portal-result';
const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
let database;

function hash(value) {
  return createHash('sha256').update(value).digest('hex');
}

function token(request, key) {
  const entries = (request.headers.get('cookie') || '').split(';')
    .map((entry) => entry.trim()).filter((entry) => entry.startsWith(key + '='));
  const value = entries[0]?.slice(key.length + 1);

  return entries.length === 1 && /^[a-f0-9]{64}$/.test(value) ? value : null;
}

function resultHeader(value) {
  return resultCookie + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + (value ? 90 : 0);
}

export async function passkeyTest(request) {
  const env = process.env;
  const session = token(request, '__Host-crm-session');
  const pin = env.PORTAL_TEST_PIN;

  if (!session || !/^[a-f0-9]{64}$/.test(pin) || env.VERCEL_ENV !== 'production' ||
      env.PORTAL_PILOT_ENABLED !== 'false' || env.PORTAL_OIDC_ORIGIN !== origin ||
      env.PORTAL_OIDC_ISSUER !== issuer || env.PORTAL_OIDC_AUTHORIZATION_ENDPOINT !== issuer + 'authorize' ||
      env.PORTAL_OIDC_TOKEN_ENDPOINT !== issuer + 'oauth/token' ||
      env.PORTAL_OIDC_JWKS_URI !== issuer + '.well-known/jwks.json') {
    return new Response(null, { status: 404, headers });
  }

  database ??= databaseFor('portal', env).db;
  const binding = hash(session + pin);
  const probe = deploymentAuth('portal', database, env, { binding, pin });
  const query = new URL(request.url).searchParams;
  const attempts = database.collection('login_attempts');

  if (request.method === 'POST') {
    return probe.start(request);
  }

  if (query.has('state') || query.has('code') || query.has('error')) {
    const checked = await probe.finish(request);
    const response = new Response(null, { status: 303, headers });
    response.headers.set('Location', origin + path);

    for (const cookie of checked.headers.getSetCookie()) {
      response.headers.append('Set-Cookie', cookie);
    }

    if (token(request, '__Host-portal-probe') && checked.headers.has('set-cookie')) {
      const receipt = randomBytes(32).toString('hex');
      await attempts.insertOne({
        _id: hash(receipt), binding, passed: checked.status === 204,
        setup: checked.headers.get('X-Portal-Setup') === 'password-only', expiresAt: new Date(Date.now() + 90000),
      });
      response.headers.append('Set-Cookie', resultHeader(receipt));
    }

    return response;
  }

  const receipt = token(request, resultCookie);
  const result = receipt && await attempts.findOneAndDelete({
    _id: hash(receipt), binding, expiresAt: { $gt: new Date() },
  });
  const message = result?.passed ? 'Passkey verified for the approved test identity.'
    : result?.setup ? 'Password accepted for setup only. If you saved a passkey, start again and choose Continue with a passkey. If you saw no prompt, stop here and report it.'
      : result ? 'The test did not receive verified passkey evidence. If you have a saved passkey, try again and choose Continue with a passkey.'
        : 'First visit? Use your test email and password to create a passkey when prompted. Already enrolled? Choose Continue with a passkey on the next screen.';
  const page = ownerPage(`<h1>Client passkey test</h1><p>${message}</p>
    <p>This check creates no client session and opens no client records.</p>
    <form method="post" action="${path}"><button>Test with Auth0</button></form>
    <p><a href="/crm">Return to the CRM</a></p>`);
  page.headers.set('Referrer-Policy', 'no-referrer');
  page.headers.set('Content-Security-Policy', page.headers.get('Content-Security-Policy')
    .replace("form-action 'self'", "form-action 'self' " + new URL(issuer).origin));
  page.headers.append('Set-Cookie', resultHeader(''));

  return page;
}
