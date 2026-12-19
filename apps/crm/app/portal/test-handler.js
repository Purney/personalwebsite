import { deploymentAuth } from '../../../../packages/crm/server/deployment.js';
import { databaseFor } from '../../../../packages/crm/server/setup.js';
import { screen } from '../../../../packages/crm/server/http.js';
import { portalOverview } from '../../../portal/app/onboarding/overview.js';
import { pilotOverview } from '../passkey-test.js';

const origin = 'https://www.william-purnell.com';
const issuer = 'https://dev-vuyze785gwn4gtrj.eu.auth0.com/';
const upstream = 'https://william-purnell-crm.vercel.app';
const home = origin + '/portal';
let auth;

function page(status, message, action, workspace = false) {
  const response = screen('portal', status, message, action, workspace);
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('Content-Security-Policy', response.headers.get('Content-Security-Policy')
    .replace("form-action 'self' https:", "form-action 'self' " + new URL(issuer).origin));

  return response;
}

export async function pilotRequest(request, client, load, clientId) {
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
    const company = await client.projectFor(canonical);

    if (company !== 'north' && company !== 'cedar') {
      return page(200, '<p>Test access only. Choose your saved passkey on the next screen and confirm on your device.</p>', 'start');
    }

    try {
      const overview = await load(company);
      const title = company === 'cedar' ? '<h2>Cedar Works</h2><p>Workflow Automation</p>'
        : '<h2>North Quay Studio</h2><p>Technical Document Search</p>';

      return page(200, '<div class="identity"><small>Fictional project · Read only</small>' + title +
        '</div><p>This preview shows sample updates. It cannot receive files or support requests.</p>' +
        portalOverview(overview), 'logout', true);
    } catch {
      return page(403, 'This test project is unavailable.', 'logout');
    }
  }

  if (url.pathname === '/portal/auth/start' && post && !url.search) {
    return client.start(canonical);
  }

  if (url.pathname === '/portal/auth/callback' && request.method === 'GET') {
    const result = await client.finish(canonical);

    if (result.status === 303) {
      return result;
    }

    const denied = page(403, 'Sign-in failed. Please use the approved test passkey.', 'start');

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

  if (env.VERCEL_ENV !== 'production' || env.PORTAL_PILOT_ENABLED !== 'false' ||
      env.PORTAL_TEST_SIGNIN !== 'enabled' ||
      !/^[a-f0-9]{64}$/.test(pin) || env.PORTAL_OIDC_ORIGIN !== origin ||
      env.PORTAL_OIDC_ISSUER !== issuer || env.PORTAL_OIDC_PASSKEY_ACR !== 'auth0-passkey-v1' ||
      env.PORTAL_OIDC_AUTHORIZATION_ENDPOINT !== issuer + 'authorize' ||
      env.PORTAL_OIDC_TOKEN_ENDPOINT !== issuer + 'oauth/token' ||
      env.PORTAL_OIDC_JWKS_URI !== issuer + '.well-known/jwks.json') {
    return page(404, 'This page is unavailable.');
  }

  try {
    auth ??= deploymentAuth('portal', databaseFor('portal', env).db, env, undefined, pin);

    return await pilotRequest(request, auth, (company) => pilotOverview(env, pin, company), env.PORTAL_OIDC_CLIENT_ID);
  } catch {
    return page(503, 'Sign-in is temporarily unavailable. Please try again later.');
  }
}
