import { nativeAuth, nativeIssuer, nativeOrigin } from '../../../../../packages/crm/server/native-auth.js';
import { databaseFor } from '../../../../../packages/crm/server/setup.js';
import { previewAccounts, previewConfig } from './preview.js';
import { boundedText } from '../../../../../packages/crm/server/recording-review.js';
import { check, digest } from '../../../../../packages/crm/server/commercial.js';
import { accessibleProjects, clientAccounts, clientMode, clientView, submitClient } from '../../../../../packages/crm/server/client-area.js';
import { escape } from '../../guidance.js';
import { offers } from '../../../../../packages/crm/server/research.js';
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

async function selectedProject(records, current, key, previewAccounts) {
  check(current?.user?.subject && current.member);
  const binding = digest([nativeIssuer, current.user.subject]);
  const projects = previewAccounts ? [] : await accessibleProjects(records, binding);
  const choices = previewAccounts ? previewAccounts.choices : projects.map(({ row, member }) => ({
    row, member, key: digest([member.id, row._id]),
    name: row.project.terms.projectName || offers[row.project.terms.offer] || 'Client project',
  }));
  const selected = key ? choices.find((entry) => entry.key === key) : choices[0];
  check(selected);
  return { selected, choices };
}

export async function deviceRequest(request, services) {
  const { auth, preview, accounts, records } = services;
  const token = read(request, cookieName);

  if (request.method === 'GET') {
    const current = await auth.session(token).catch(() => null);

    if (!current) {
      return devicePage();
    }

    const key = new URL(request.url).searchParams.get('project');
    const { selected, choices } = await selectedProject(records, current, key, preview && accounts);
    const view = preview ? await accounts.project(current.member, selected.key) :
      clientView(selected.row, selected.member.id, Date.now());
    const navigation = choices.length > 1 ? `<nav aria-label="Your projects"><strong>Your projects</strong>
      <ul>${choices.map((item) => `<li><a href="/portal?project=${item.key}"${item === selected ? ' aria-current="page"' : ''}>
        ${escape(item.name)}${item === selected ? ' · Current project' : ''}</a></li>`).join('')}</ul></nav>` :
      selected.row.project.terms.projectName ? `<strong>${escape(selected.name)}</strong>` : '';
    return devicePage(current, navigation + clientPanel({ ...view, projectKey: selected.key }));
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
  const fields = new URLSearchParams(await boundedText(request.body, 12000));
  const key = fields.get('project');

  check(fields.getAll('project').length === 1 && /^[a-f0-9]{64}$/.test(key));
  fields.delete('project');

  const resolve = async () => {
    const current = await auth.session(read(request, cookieName));
    return preview ? current?.member : (await selectedProject(records, current, key)).selected.member.id;
  };
  const member = await resolve();
  check(member);

  if (preview) {
    await accounts.submit(member, fields, key);
  } else if (fields.size === 1 && fields.has('download')) {
    return downloadPdf(records, resolve, fields.get('download'));
  } else {
    await submitClient(records, member, fields);
  }

  const path = '/portal?project=' + key;
  return new Response(null, { status: 303, headers: { ...baseHeaders, Location: nativeOrigin + path } });
}

export async function handleDevice(request) {
  const url = new URL(request.url);
  const env = process.env;

  const project = url.searchParams.get('project');

  if (project && request.method === 'GET' && url.pathname === '/portal' &&
      url.searchParams.getAll('project').length === 1 && /^[a-f0-9]{64}$/.test(project)) {
    url.searchParams.delete('project');
  }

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
