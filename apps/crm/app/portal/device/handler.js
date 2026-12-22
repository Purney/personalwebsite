import { nativeAuth, nativeOrigin } from '../../../../../packages/crm/server/native-auth.js';
import { databaseFor } from '../../../../../packages/crm/server/setup.js';
import { previewAccounts, previewConfig } from './preview.js';
import { boundedText } from '../../../../../packages/crm/server/recording-review.js';
import { check } from '../../../../../packages/crm/server/commercial.js';
import { clientAccounts, clientMode, clientView, memberQuery, submitClient } from '../../../../../packages/crm/server/client-area.js';
import { sendAlert } from '../../../../../packages/crm/server/mail.js';
import { downloadPdf } from '../../../../../packages/crm/server/client-documents.js';
import { clientPanel } from '../client.js';
import { devicePage } from './ui.js';

const baseHeaders = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' };
const cookieName = '__Host-device-session';
const flowName = '__Host-device-flow';
let authDb;
let records;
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

function connect(env) {
  const preview = previewConfig(env);
  check(preview || nativeLive(env));
  authDb ??= databaseFor('portal', env).db;

  if (!preview) {
    records ??= databaseFor('records', env).db;
  }

  const accounts = preview ? previewAccounts(authDb, preview) : clientAccounts(records);
  const auth = nativeAuth(authDb, {
    space: preview ? 'preview' : 'live', key: env.PORTAL_NATIVE_KEY.trim(), accounts,
    send: async (email, subject, message, html) => {
      check(preview ? email === preview.email : env.PORTAL_MAIL === 'enabled' && env.CRM_MAILGUN_KEY);
      await sendAlert(email, subject, message, html);
    },
  });
  return { auth, preview, accounts, records };
}

export async function deviceRequest(request, services) {
  const { auth, preview, accounts, records } = services;
  const token = read(request, cookieName);

  if (request.method === 'GET') {
    const current = await auth.session(token).catch(() => null);

    if (!current) {
      return devicePage();
    }

    if (preview) {
      return devicePage(current, clientPanel(await accounts.project(current.member)));
    }

    const row = await records.collection('opportunities').findOne(memberQuery(current.member));
    return devicePage(current, clientPanel(clientView(row, current.member, Date.now())));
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
  }

  return Response.json(body, { headers });
}

export async function projectRequest(request, { auth, preview, accounts, records }) {
  check(request.method === 'POST' && request.headers.get('origin') === nativeOrigin &&
    request.headers.get('content-type')?.split(';')[0] === 'application/x-www-form-urlencoded');
  const resolve = async () => (await auth.session(read(request, cookieName)))?.member;
  const fields = new URLSearchParams(await boundedText(request.body, 12000));
  const member = await resolve();
  check(member);

  if (preview) {
    await accounts.submit(member, fields);
  } else if (fields.size === 1 && fields.has('download')) {
    return downloadPdf(records, resolve, fields.get('download'));
  } else {
    await submitClient(records, member, fields);
  }

  return new Response(null, { status: 303, headers: { ...baseHeaders, Location: nativeOrigin + '/portal' } });
}

export async function handleDevice(request) {
  const url = new URL(request.url);
  const env = process.env;

  if ((!previewConfig(env) && !nativeLive(env)) ||
      ![nativeOrigin, 'https://william-purnell-crm.vercel.app'].includes(url.origin) ||
      !['/portal', '/portal/device', '/portal/auth/start'].includes(url.pathname) || (url.search && (url.searchParams.size !== 1 ||
        url.searchParams.get('host') !== new URL(nativeOrigin).host))) {
    return new Response(null, { status: 404, headers: baseHeaders });
  }

  try {
    const services = connect(env);
    ready ??= services.auth.prepare().catch((error) => {
      ready = null;
      throw error;
    });
    await ready;

    if (url.pathname === '/portal/auth/start') {
      return await projectRequest(request, services);
    }

    return await deviceRequest(request, services);
  } catch {
    return new Response('Sign-in unavailable. Return to /portal and try again.', {
      status: request.method === 'POST' ? 403 : 503, headers: baseHeaders,
    });
  }
}
