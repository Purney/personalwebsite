import { brand, workspaceStyle } from '../../../packages/crm/server/workspace-style.js';

export function screen(app, status, message, action, fingerprint, controls = '') {
  const registration = typeof fingerprint === 'string' && /^[a-f0-9]{64}$/.test(fingerprint)
    ? `<section><strong>Owner fingerprint</strong><code>${fingerprint}</code></section>`
    : '';
  const title = app === 'crm' ? 'Owner workspace' : 'Client portal';
  const button = action === 'logout' ? 'Sign out' : 'Sign in with Google';
  const form = action ? `<form method="post" action="/crm/auth/${action}"><button>${button}</button></form>` : '';

  return new Response(`<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | William Purnell</title>
<style>
${workspaceStyle}
</style></head><body class="entry"><main>${brand}
<h1>${title}</h1><p>${message}</p>${registration}${controls}
${controls && action === 'start' ? '<details><summary>First setup or lost your passkey?</summary><p>Use your Workspace password and a second Google check. Open Owner passkey within five minutes to register a device.</p>' + form + '</details>' : form}
${action === 'start' ? '<details><summary>Looking for your project?</summary><p>Clients use a separate passkey sign-in. <a href="/portal">Open the client portal</a></p></details>' : ''}
</main></body></html>`, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://accounts.google.com",
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'origin',
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
