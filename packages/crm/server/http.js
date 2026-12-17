import { databaseFor } from './setup.js';
import { deploymentAuth } from './deployment.js';
import { MongoClient } from 'mongodb';
import { overviewStyles, portalOverview } from '../../../apps/portal/app/onboarding/overview.js';
import { validId } from './portal-access.js';

export function screen(app, status, message, action, workspace = false) {
  const title = app === 'crm' ? 'Owner workspace' : 'Client portal';
  const button = action === 'logout' ? 'Sign out' : app === 'portal' ? 'Continue with a passkey' : 'Sign in';
  const prefix = app === 'crm' ? '/crm' : '/portal';
  const form = action ? `<form method="post" action="${prefix}/auth/${action}"><button>${button}</button></form>` : '';

  return new Response(`<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | William Purnell</title>
<style>
body{margin:0;display:grid;place-items:center;min-height:100svh;background:#050a17;color:#e2e8f0;font:1rem/1.6 system-ui,sans-serif}
main{width:min(26rem,84vw);padding:3rem 0;border-top:2px solid #ffbf00}
strong{color:#ffbf00;text-transform:uppercase;letter-spacing:.16em;font-size:.8rem}
h1{font-size:clamp(2rem,7vw,2.8rem);line-height:1.15;letter-spacing:-.04em;margin:1rem 0}
button{font:inherit;font-weight:700;color:#050a17;background:#ffbf00;border:none;border-radius:.35rem;padding:.75rem 2rem;margin-top:1rem;cursor:pointer}
button:focus-visible{outline:3px solid white;outline-offset:5px}
${workspace ? 'main{width:min(66rem,88vw)}' + overviewStyles : ''}
</style></head><body><main><strong>William Purnell</strong>
<h1>${title}</h1><div>${message}</div>${form}</main></body></html>`, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https:",
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'origin',
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export function privateRoutes(app, env = process.env) {
  let auth;
  let published;

  return async function handle(request) {
    const url = new URL(request.url);
    const origin = url.origin;
    const pathname = app === 'crm' ? url.pathname.replace(/^\/crm(?=\/|$)/, '') || '/'
      : url.pathname.replace(/^\/portal(?=\/|$)/, '') || '/';
    const expected = env[app.toUpperCase() + '_OIDC_ORIGIN'];

    try {
      if (app === 'portal' && !/^\/portal(?:\/|$)/.test(url.pathname)) {
        return screen(app, 404, 'This page is unavailable.');
      }

      if (!expected) {
        return screen(app, 503, 'Sign-in is not configured yet.');
      }

      if (origin !== expected) {
        return new Response(null, { status: 403, headers: { 'Cache-Control': 'no-store' } });
      }

      if (!auth) {
        const { db } = databaseFor(app, env);
        auth = deploymentAuth(app, db, env);
      }

      if (pathname === '/' && request.method === 'GET') {
        const signedIn = app === 'crm' ? await auth.resolveOwner(request) : await auth.signedIn(request);

        if (signedIn) {
          if (app === 'portal' && env.PORTAL_READ_URI?.startsWith('mongodb+srv://') &&
              env.PORTAL_READ_URI !== env.PORTAL_AUTH_URI && /^portal_published_(preview|production)$/.test(env.PORTAL_READ_DB)) {
            const id = url.searchParams.get('agreement');

            if ((url.searchParams.size && (!validId(id) || url.searchParams.size !== 1)) ||
                !env.PORTAL_READ_DB.endsWith('_' + env.VERCEL_ENV)) {
              return screen(app, 403, 'Open your approved agreement link.', 'logout');
            }

            published ??= new MongoClient(env.PORTAL_READ_URI, { tls: true, tlsAllowInvalidCertificates: false,
              tlsAllowInvalidHostnames: false, maxPoolSize: 3 }).db(env.PORTAL_READ_DB);
            if (!id) {
              const agreements = await auth.agreements(request, published);
              const links = agreements.map((value, i) => `<p><a style="color:#ffbf00" href="/portal?agreement=${value}">Open agreement ${i + 1}</a></p>`);
              return screen(app, 200, links.join('') || 'No active agreements.', 'logout');
            }

            const data = await auth.readOverview(request, published, id);
            return screen(app, data ? 200 : 403, data ? portalOverview(data) : 'Agreement unavailable.', 'logout', Boolean(data));
          }

          return screen(app, 200, 'You’re signed in. Your workspace is being prepared.', 'logout');
        }

        const message = app === 'portal'
          ? 'First visit? Open the invitation sent to your work email to set up your passkey. Returning clients can sign in below.'
          : 'Use the account registered for this workspace.';

        return screen(app, 200, message, 'start');
      }

      let response;

      if (pathname === '/auth/start' && request.method === 'POST') {
        response = await auth.start(request);
      } else if (pathname === '/auth/callback' && request.method === 'GET') {
        response = await auth.finish(request);
      } else if (pathname === '/auth/logout' && request.method === 'POST') {
        response = await auth.logout(request);

        if (response.ok) {
          const headers = new Headers(response.headers);
          headers.set('Location', app === 'crm' ? origin + '/crm' : origin + '/portal');

          return new Response(null, { status: 303, headers });
        }
      } else {
        return screen(app, 404, 'This page is unavailable.');
      }

      if (response.status === 403) {
        const denied = screen(app, 403, 'We couldn’t verify your sign-in. Please try again.', 'start');

        for (const value of response.headers.getSetCookie()) {
          denied.headers.append('Set-Cookie', value);
        }

        return denied;
      }

      if (response.status === 429) {
        return screen(app, 429, 'Please wait a minute before trying again.', 'start');
      }

      return response;
    } catch {
      return screen(app, 503, 'Sign-in is temporarily unavailable. Please try again later.');
    }
  };
}
