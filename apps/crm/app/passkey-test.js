import { createHash, randomBytes } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { readPilot } from '../preview/portal-pilot.mjs';
import { overviewStyles, portalOverview } from '../../portal/app/onboarding/overview.js';
import { deploymentAuth } from '../../../packages/crm/server/deployment.js';
import { databaseFor } from '../../../packages/crm/server/setup.js';
import { ownerPage } from './dashboard.js';

const origin = 'https://www.william-purnell.com';
const path = '/crm/auth/passkey';
const issuer = 'https://dev-vuyze785gwn4gtrj.eu.auth0.com/';
const resultCookie = '__Host-portal-result';
const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
let database;
let published;

export async function pilotOverview(env, pin, company = 'north') {
  if (env.PORTAL_READ_DB !== 'portal_published_production' ||
      !env.PORTAL_READ_URI?.startsWith('mongodb+srv://portal_published_reader:')) {
    throw new Error('Pilot reader unavailable');
  }

  published ??= new MongoClient(env.PORTAL_READ_URI, { tls: true, maxPoolSize: 2, serverSelectionTimeoutMS: 5000 });
  const options = published.options;

  if (options.srvHost !== 'bookings.ndxbjqn.mongodb.net' || options.tls !== true ||
      options.tlsInsecure || options.tlsAllowInvalidCertificates || options.tlsAllowInvalidHostnames) {
    throw new Error('Unexpected pilot connection');
  }

  return readPilot(published.db(env.PORTAL_READ_DB), pin, company);
}

async function preview(env, pin) {
  const overview = await pilotOverview(env, pin);

  return `<p>Private preview · Fictional client · Read only</p><h1>North Quay Studio</h1>
    <p>Technical Document Search</p>${portalOverview(overview)}
    <p>Passkey verified. Refreshing this page will close the preview.</p>`;
}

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
        expiresAt: new Date(Date.now() + 90000),
      });
      response.headers.append('Set-Cookie', resultHeader(receipt));
    }

    return response;
  }

  const receipt = token(request, resultCookie);
  const result = receipt && await attempts.findOneAndDelete({
    _id: hash(receipt), binding, expiresAt: { $gt: new Date() },
  });
  let content;

  if (result?.passed === true) {
    try {
      content = await preview(env, pin);
    } catch {
      content = '<h1>Preview unavailable</h1><p>Passkey verified. The fictional workspace could not be loaded.</p>';
    }
  } else {
    const message = result ? 'Passkey verification failed. Select the saved test account and try again.'
      : 'On the next screen, choose Continue with a passkey. Leave the email field blank.';
    content = `<h1>Client workspace preview</h1><p>${message}</p>
      <p>This one-time preview uses fictional data and creates no client session.</p>
      <form method="post" action="${path}"><button>Test saved passkey</button></form>`;
  }

  const page = ownerPage(content + '<p><a href="/crm">Return to the CRM</a></p>', overviewStyles, 'Client passkey test');
  page.headers.set('Referrer-Policy', 'no-referrer');
  page.headers.set('Content-Security-Policy', page.headers.get('Content-Security-Policy')
    .replace("form-action 'self'", "form-action 'self' " + new URL(issuer).origin));
  page.headers.append('Set-Cookie', resultHeader(''));

  return page;
}
