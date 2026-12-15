import { createAuth } from '../../../packages/crm/server/auth.js';
import { databaseFor } from '../../../packages/crm/server/setup.js';
import { workspace, changeInbox } from '../../../packages/crm/server/inbox.js';
import { dashboard } from './dashboard.js';
import { screen } from './screen.js';

const origin = 'https://www.william-purnell.com';
const home = origin + '/crm';
const privateHeaders = { 'Cache-Control': 'private, no-store' };

let records;

export function recordDatabase() {
  if (!records) {
    records = databaseFor('records', process.env).db;
  }

  return records;
}

function back(headers = new Headers(privateHeaders)) {
  headers.set('Location', home);

  return new Response(null, { status: 303, headers });
}

export function ownerRoutes(auth, connect, mailReady = false, rehearsal = false) {
  return async function handle(request) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/crm(?=\/|$)/, '') || '/';
    const post = request.method === 'POST';

    // The public rewrite changes the upstream host. Never trust a forwarded
    // host for the redirect URI, session audience, or same-origin checks.
    if (![origin, 'https://william-purnell-crm.vercel.app'].includes(url.origin) ||
        (post && request.headers.get('origin') !== origin)) {
      return new Response(null, { status: 403, headers: privateHeaders });
    }

    const canonical = new Request(home + (path === '/' ? '' : path) + url.search, {
      headers: request.headers, method: request.method,
    });

    if (path === '/auth/start' && post) {
      return auth.start(canonical);
    }

    if (path === '/auth/callback' && request.method === 'GET') {
      const result = await auth.finish(canonical);

      if (result.status === 403) {
        const denied = screen('crm', 403, 'Use the registered owner account with recent Google MFA.', 'start');

        for (const value of result.headers.getSetCookie()) {
          denied.headers.append('Set-Cookie', value);
        }

        return denied;
      }

      return result;
    }

    if (path === '/auth/logout' && post) {
      const result = await auth.logout(canonical);

      return result.ok ? back(new Headers(result.headers)) : result;
    }

    if (path !== '/' || (!post && request.method !== 'GET')) {
      return new Response(null, { status: 404, headers: privateHeaders });
    }

    const actor = await auth.resolveOwner(canonical);

    if (!actor) {
      return screen('crm', post ? 403 : 200, 'Sign in with your Google Workspace account and MFA.', 'start');
    }

    if (url.searchParams.has('research')) {
      if (!rehearsal || post || url.searchParams.size !== 1) {
        return new Response(null, { status: 404, headers: privateHeaders });
      }

      const { researchPage } = await import('./research.js');

      return researchPage(url.searchParams.get('research'));
    }

    const db = connect();

    if (!post) {
      return dashboard({ ...await workspace(db), mailReady: mailReady && !rehearsal, rehearsal });
    }

    if (request.headers.get('content-type') !== 'application/x-www-form-urlencoded' ||
        !/^\d{1,3}$/.test(request.headers.get('content-length') || '')) {
      return new Response(null, { status: 400, headers: privateHeaders });
    }

    const fields = new URLSearchParams(await request.text());
    const [[action, value] = []] = fields;

    if (fields.size !== 1 || (action === 'email' && (!mailReady || rehearsal)) ||
        !await changeInbox(db, actor, action, value)) {
      return new Response(null, { status: 400, headers: privateHeaders });
    }

    return back();
  };
}

export function ownerWorkspace(config) {
  const ownerSubject = process.env.CRM_OIDC_OWNER_SUBJECT;

  if (!/^[a-f0-9]{64}$/.test(ownerSubject) || process.env.CRM_AUTH_URI === process.env.CRM_RECORDS_URI) {
    throw new Error('Missing owner binding or separate CRM credentials');
  }

  const auth = createAuth({
    app: 'crm', config, origin, ownerSubject, ownerAcr: 'google-mfa',
    db: databaseFor('crm', process.env).db,
  });

  const mailReady = process.env.VERCEL_ENV === 'production' &&
    Boolean(process.env.CRM_MAILGUN_KEY && process.env.CRON_SECRET?.length >= 32);

  return ownerRoutes(auth, recordDatabase, mailReady, process.env.CRM_RESEARCH_DEMO === 'true');
}
