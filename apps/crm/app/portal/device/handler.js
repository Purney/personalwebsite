import { nativeAuth, nativeIssuer, nativeOrigin } from '../../../../../packages/crm/server/native-auth.js';
import { databaseFor } from '../../../../../packages/crm/server/setup.js';
import { deploymentAuth } from '../../../../../packages/crm/server/deployment.js';
import { boundedText } from '../../../../../packages/crm/server/recording-review.js';
import { check, digest } from '../../../../../packages/crm/server/commercial.js';
import { clientAccounts, clientMode, clientView, memberQuery } from '../../../../../packages/crm/server/client-area.js';
import { sendAlert } from '../../../../../packages/crm/server/mail.js';
import { pilotOverview } from '../../passkey-test.js';
import { portalOverview } from '../../../../portal/app/onboarding/overview.js';
import { clientPanel } from '../client.js';
import { devicePage } from './ui.js';

const baseHeaders = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' };
const cookieName = '__Host-device-session';
const flowName = '__Host-device-flow';
let authDb;
let records;
let legacy;
let ready;

function read(request, name) {
  const values = (request.headers.get('cookie') || '').split(';').map((part) => part.trim())
    .filter((part) => part.startsWith(name + '='));
  const value = values[0]?.slice(name.length + 1);
  return values.length === 1 && /^[a-f0-9]{64}$/.test(value) ? value : '';
}

function cookie(name, value, seconds) {
  return name + '=' + value + '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=' + (value ? seconds : 0);
}

export function nativeLive(env) {
  return clientMode(env) && env.PORTAL_NATIVE_LIVE === 'enabled';
}

export function nativePilot(env) {
  return env.VERCEL_ENV === 'production' && env.PORTAL_TEST_SIGNIN === 'enabled' &&
    env.PORTAL_PILOT_ENABLED === 'false' && env.PORTAL_LIVE !== 'enabled' &&
    /^[a-f0-9]{64}$/.test(env.PORTAL_NATIVE_KEY?.trim()) &&
    [env.PORTAL_TEST_PIN, env.PORTAL_CEDAR_PIN].every((pin) => /^[a-f0-9]{64}$/.test(pin)) &&
    env.PORTAL_TEST_PIN !== env.PORTAL_CEDAR_PIN;
}

export function testAccounts(env) {
  function subject(name) {
    check(['north', 'cedar'].includes(name));
    return digest(['device-pilot', name, env.PORTAL_TEST_PIN, env.PORTAL_CEDAR_PIN]);
  }

  return {
    subject,

    async identity(issuer, id) {
      const name = ['north', 'cedar'].find((value) => subject(value) === id);
      return issuer === nativeIssuer && name ? { active: true, _id: name, email: name } : null;
    },

    async recordLogin() {
      // Fictional sign-ins stay in the isolated authentication audit.
    },
  };
}

function connect(env, request) {
  const pilot = nativePilot(env);
  check(pilot || nativeLive(env));
  authDb ??= databaseFor('portal', env).db;

  if (pilot) {
    legacy ??= deploymentAuth('portal', authDb, env, undefined, env.PORTAL_TEST_PIN);
  } else {
    records ??= databaseFor('records', env).db;
  }

  const bootstrap = () => legacy.projectFor(new Request(nativeIssuer, { headers: request.headers }));
  const auth = nativeAuth(authDb, {
    space: pilot ? 'pilot' : 'live', key: env.PORTAL_NATIVE_KEY.trim(), bootstrap,
    accounts: pilot ? testAccounts(env) : clientAccounts(records),
    send: async (...args) => {
      check(!pilot && env.PORTAL_MAIL === 'enabled' && env.CRM_MAILGUN_KEY);
      await sendAlert(...args);
    },
  });
  return { auth, pilot, bootstrap, legacy, records };
}

export async function nativeMember(request, env) {
  check(nativeLive(env));
  const { auth } = connect(env, request);
  return (await auth.session(read(request, cookieName)))?.member;
}

export async function deviceRequest(request, services) {
  const { auth, pilot, bootstrap, legacy, records, load } = services;
  const token = read(request, cookieName);

  if (request.method === 'GET') {
    const current = await auth.session(token).catch(() => null);

    if (!current) {
      return devicePage(pilot, pilot ? await bootstrap() : null);
    }

    if (pilot) {
      const company = current.member;
      check(['north', 'cedar'].includes(company));
      return devicePage(true, null, current, '<h2>' + (company === 'north' ? 'North Quay Studio' : 'Cedar Works') +
        '</h2><p>Fictional project · Read only</p>' + portalOverview(await load(company)));
    }

    const row = await records.collection('opportunities').findOne(memberQuery(current.member));
    return devicePage(false, null, current, clientPanel(clientView(row, current.member, Date.now())));
  }

  check(request.method === 'POST' && request.headers.get('origin') === nativeOrigin &&
    request.headers.get('content-type') === 'application/json' && request.body);
  const input = JSON.parse(await boundedText(request.body, 32000));
  check(typeof input?.action === 'string');
  const result = await auth.act(input, read(request, flowName), token, request.headers.get('x-vercel-forwarded-for') || 'shared');
  const { session, flow, clear, ...body } = result;
  const headers = new Headers(baseHeaders);
  headers.append('Set-Cookie', cookie(flowName, flow || '', 300));

  if (session || clear || input.action === 'setup') {
    if (input.action === 'setup') {
      await auth.act({ action: 'logout' }, '', token);
    }

    headers.append('Set-Cookie', cookie(cookieName, session || '', 28800));
    if (pilot) {
      const response = await legacy.logout(new Request(nativeIssuer, { method: 'POST', headers: request.headers }));
      check(response.ok);
      for (const item of response.headers.getSetCookie()) {
        headers.append('Set-Cookie', item);
      }
    }
  }

  return Response.json(body, { headers });
}

export async function handleDevice(request) {
  const url = new URL(request.url);
  const env = process.env;

  if ((!nativePilot(env) && !nativeLive(env)) ||
      ![nativeOrigin, 'https://william-purnell-crm.vercel.app'].includes(url.origin) ||
      url.pathname !== '/portal/device' || (url.search && (url.searchParams.size !== 1 ||
        url.searchParams.get('host') !== new URL(nativeOrigin).host))) {
    return new Response(null, { status: 404, headers: baseHeaders });
  }

  try {
    const services = connect(env, request);
    ready ??= services.auth.prepare().catch((error) => {
      ready = null;
      throw error;
    });
    await ready;
    services.load = (company) => pilotOverview(env, env.PORTAL_TEST_PIN, company);
    return await deviceRequest(request, services);
  } catch {
    return new Response('Sign-in unavailable. Return to /portal and try again.', {
      status: request.method === 'POST' ? 403 : 503, headers: baseHeaders,
    });
  }
}
