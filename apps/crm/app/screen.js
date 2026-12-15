export function screen(app, status, message, action, fingerprint) {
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
body{margin:0;display:grid;place-items:center;min-height:100svh;background:#050a17;color:#e2e8f0;font:1rem/1.6 system-ui,sans-serif}
main{width:min(26rem,84vw);padding:3rem 0;border-top:2px solid #ffbf00}
strong{color:#ffbf00;text-transform:uppercase;letter-spacing:.16em;font-size:.8rem}
code{display:block;overflow-wrap:anywhere;background:#101829;padding:1rem;border-radius:.35rem;user-select:all;margin-top:.5rem}
h1{font-size:clamp(2rem,7vw,2.8rem);line-height:1.15;letter-spacing:-.04em;margin:1rem 0}
button{font:inherit;font-weight:700;color:#050a17;background:#ffbf00;border:none;border-radius:.35rem;padding:.75rem 2rem;margin-top:1rem;cursor:pointer}
button:focus-visible{outline:3px solid white;outline-offset:5px}
</style></head><body><main><strong>William Purnell</strong>
<h1>${title}</h1><p>${message}</p>${registration}${form}</main></body></html>`, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://accounts.google.com",
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'origin',
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
