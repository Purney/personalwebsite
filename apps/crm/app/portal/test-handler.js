import { deploymentAuth } from '../../../../packages/crm/server/deployment.js';
import { databaseFor } from '../../../../packages/crm/server/setup.js';
import { screen } from '../../../../packages/crm/server/http.js';
import { portalOverview } from '../../../portal/app/onboarding/overview.js';
import { pilotOverview } from '../passkey-test.js';

const origin = 'https://www.william-purnell.com';
const issuer = 'https://dev-vuyze785gwn4gtrj.eu.auth0.com/';
const upstream = 'https://william-purnell-crm.vercel.app';
const home = origin + '/portal';
import { clientAccounts, clientMode, clientView, memberQuery, submitClient } from '../../../../packages/crm/server/client-area.js';
import { boundedText } from '../../../../packages/crm/server/recording-review.js';
import { downloadPdf } from '../../../../packages/crm/server/client-documents.js';
import { clientPanel, welcome } from './client.js';
import { nativeLive, nativeMember, nativePilot } from './device/handler.js';

let auth;
let liveAuth;
let recordsDb;

const resetForm = `<details><summary>Having trouble signing in?</summary>
  <p>Clear the portal and Auth0 session in this browser. Your saved passkey stays on your device.
  When you return, choose Continue with a passkey and select your test account.</p>
  <form method="post" action="/portal/auth/logout"><button>Reset portal sign-in</button></form></details>`;

const pilotHelp = {
  challenge: 'This sign-in expired or was replaced. Start again in one tab and finish within five minutes.',
  provider: 'Auth0 stopped sign-in before it finished. Reset portal sign-in and try your saved passkey again.',
  exchange: 'The portal couldn’t complete sign-in with Auth0. Start again without refreshing this page.',
  setup: 'Setup finished without confirming a passkey. Sign in again with the saved passkey.',
  proof: 'The portal couldn’t verify fresh passkey evidence. Reset portal sign-in and choose your saved passkey.',
  freshness: 'A recent sign-in with a verified email is required. Reset portal sign-in and try again.',
  identity: 'The selected account doesn’t match a test account. Choose the passkey saved for your test email.',
};

function page(status, message, action, workspace = false) {
  const response = screen('portal', status, message, action, workspace);
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('Content-Security-Policy', response.headers.get('Content-Security-Policy')
    .replace("form-action 'self' https:", "form-action 'self' " + new URL(issuer).origin));

  return response;
}

export async function pilotRequest(request, client, load, clientId, records) {
  const url = new URL(request.url);
  const post = request.method === 'POST';

  if (![origin, upstream].includes(url.origin) || (post && request.headers.get('origin') !== origin)) {
    return page(403, 'Open the portal on the William Purnell website.');
  }

  // Next forwards the matched host as a query parameter on the external rewrite.
  // Discard only that exact marker. Never derive the origin from it.
  if (url.searchParams.getAll('host').length === 1 && url.searchParams.get('host') === new URL(origin).host) {
    url.searchParams.delete('host');
  }

  const canonical = new Request(origin + url.pathname + url.search, {
    headers: request.headers, method: request.method,
  });

  if (url.pathname === '/portal' && request.method === 'GET' && !url.search) {
    if (records) {
      const member = await client.resolveClient(canonical);

      if (!member) {
        return page(200, welcome());
      }

      const row = await records.collection('opportunities').findOne(memberQuery(member));
      return page(200, clientPanel(clientView(row, member, Date.now())), 'logout', true);
    }

    const company = await client.projectFor(canonical);

    if (company !== 'north' && company !== 'cedar') {
      const alternative = nativePilot(process.env) ? '<p><a href="/portal/device">Try the new sign-in</a></p>' : '';
      return page(200, '<p>Test access only. Choose your saved passkey on the next screen and confirm on your device.</p>' + alternative + resetForm, 'start');
    }

    try {
      const overview = await load(company);
      const title = company === 'cedar' ? '<h2>Cedar Works</h2><p>Workflow Automation</p>'
        : '<h2>North Quay Studio</h2><p>Technical Document Search</p>';

      return page(200, '<div class="identity"><small>Fictional project · Read only</small>' + title +
        '</div><p>This preview shows sample updates. It cannot receive files or support requests.</p>' +
        (nativePilot(process.env) ? '<p><a href="/portal/device">Set up the new test login</a></p>' : '') +
        portalOverview(overview), 'logout', true);
    } catch {
      return page(403, 'This test project is unavailable.', 'logout');
    }
  }

  if (url.pathname === '/portal/auth/start' && post && !url.search) {
    if (records && request.body) {
      try {
        if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
          return page(415, 'Unsupported form.');
        }

        const fields = new URLSearchParams(await boundedText(request.body, 12000));

        if (fields.size === 1 && fields.has('download')) {
          return await downloadPdf(records, () => client.resolveClient(canonical), fields.get('download'));
        }

        if (fields.has('action')) {
          await submitClient(records, await client.resolveClient(canonical), fields);
          return new Response(null, { status: 303, headers: { Location: home, 'Cache-Control': 'no-store' } });
        }

        if (fields.size) {
          const code = fields.get('code')?.trim() || undefined;
          const method = fields.get('provider') ?? 'passkey';

          if (fields.size !== Number(fields.has('code')) + Number(fields.has('provider')) ||
              (!code && fields.has('code'))) {
            return page(400, '<p role="alert">Check your invitation code.</p>' + welcome());
          }

          const started = await client.start(canonical, code, method);

          if (started.status === 403) {
            return page(403, '<p role="alert">Check your invitation code and sign-in method.</p>' + welcome());
          }

          return started;
        }
      } catch {
        return page(409, '<a href="/portal">Reload your project</a> and check the current status before trying again.');
      }
    }

    return client.start(canonical);
  }

  if (url.pathname === '/portal/auth/callback' && request.method === 'GET') {
    const result = await client.finish(canonical);

    if (result.status === 303) {
      return result;
    }

    const reason = result.headers.get('X-Pilot-Signin');
    const help = Object.hasOwn(pilotHelp, reason) ? pilotHelp[reason] : 'Sign-in failed. Start again from the portal.';
    const denied = records ? page(403, '<p role="alert">Check your invitation, verify your email and use the same sign-in method you registered.</p>' + welcome())
      : page(403, '<p>' + help + '</p>' + resetForm, 'start');

    for (const cookie of result.headers.getSetCookie()) {
      denied.headers.append('Set-Cookie', cookie);
    }

    return denied;
  }

  if (url.pathname === '/portal/auth/logout' && post && !url.search) {
    const result = await client.logout(canonical);

    if (!result.ok) {
      return result;
    }

    const logout = new URL('v2/logout', issuer);
    logout.searchParams.set('client_id', clientId);
    logout.searchParams.set('returnTo', home);
    const headers = new Headers(result.headers);
    headers.set('Location', logout.href);

    return new Response(null, { status: 303, headers });
  }

  return page(404, 'This page is unavailable.');
}

export async function portalPilot(request) {
  const env = process.env;
  const pin = env.PORTAL_TEST_PIN;

  if (nativeLive(env)) {
    const url = new URL(request.url);
    if (url.pathname === '/portal' && request.method === 'GET') {
      return new Response(null, { status: 303, headers: { Location: home + '/device', 'Cache-Control': 'no-store' } });
    }

    if (url.pathname !== '/portal/auth/start' || request.method !== 'POST') {
      return page(404, 'This page is unavailable.');
    }

    try {
      recordsDb ??= databaseFor('records', env).db;
      return await pilotRequest(request, { resolveClient: () => nativeMember(request, env) }, null, null, recordsDb);
    } catch {
      return page(403, '<a href="/portal">Sign in again</a>');
    }
  }

  if (env.VERCEL_ENV !== 'production' || env.PORTAL_PILOT_ENABLED !== 'false' ||
      (!clientMode(env) && (env.PORTAL_TEST_SIGNIN !== 'enabled' || !/^[a-f0-9]{64}$/.test(pin))) ||
      env.PORTAL_OIDC_ORIGIN !== origin ||
      env.PORTAL_OIDC_ISSUER !== issuer || env.PORTAL_OIDC_PASSKEY_ACR !== 'auth0-passkey-v1' ||
      env.PORTAL_OIDC_AUTHORIZATION_ENDPOINT !== issuer + 'authorize' ||
      env.PORTAL_OIDC_TOKEN_ENDPOINT !== issuer + 'oauth/token' ||
      env.PORTAL_OIDC_JWKS_URI !== issuer + '.well-known/jwks.json') {
    return page(404, 'This page is unavailable.');
  }

  try {
    if (clientMode(env)) {
      recordsDb ??= databaseFor('records', env).db;
      const records = recordsDb;
      liveAuth ??= deploymentAuth('portal', databaseFor('portal', env).db, env, undefined, undefined, clientAccounts(records));
      return await pilotRequest(request, liveAuth, null, env.PORTAL_OIDC_CLIENT_ID, records);
    }

    auth ??= deploymentAuth('portal', databaseFor('portal', env).db, env, undefined, pin);

    return await pilotRequest(request, auth, (company) => pilotOverview(env, pin, company), env.PORTAL_OIDC_CLIENT_ID);
  } catch {
    return page(503, 'Sign-in is temporarily unavailable. Please try again later.');
  }
}
