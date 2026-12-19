import { createHash, randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { inspectFolder } from '../packages/crm/server/workspace-sync.js';

const owner = 'hello@william-purnell.com';
const scopes = ['drive.file', 'gmail.metadata'].map((s) => 'https://www.googleapis.com/auth/' + s);
const { CRM_PICKER_KEY: key, CRM_DRIVE_ROOT: root, CRM_DRIVE_PARENT: parent, CRM_SUPPORT_LABEL: label } = process.env;
const { installed } = JSON.parse(await readFile(process.argv[2], 'utf8'));
const app = installed?.client_id?.split('-')[0];

if (!installed?.client_secret || !/^\d+$/.test(app) || !/^[\w-]{25,80}$/.test(key || '') ||
    !/^Label_\d+$/.test(label) || ![root, parent].every((id) => /^[\w-]{10,180}$/.test(id || ''))) {
  throw new Error('Supply the dedicated desktop client, restricted Picker key and verified Workspace settings.');
}

const nonce = () => randomBytes(32).toString('base64url');
const state = nonce();
const verifier = nonce();
const capability = nonce();
const server = createServer();
// Match the exact website restriction configured for the Picker key.
server.listen(48193, '127.0.0.1');
await once(server, 'listening');

const origin = 'http://127.0.0.1:' + server.address().port;
const redirect = origin + '/callback';
const timer = setTimeout(() => server.close(), 600000);
let used = false;
let grant;
let busy = false;

async function read(url) {
  const response = await fetch(url, {
    headers: { Authorization: 'Bearer ' + grant.access_token },
    signal: AbortSignal.timeout(10000), redirect: 'error',
  });

  if (!response.ok) {
    throw new Error('Google resource unavailable');
  }

  return response.json();
}

function picker() {
  return `<!doctype html><html lang="en"><title>CRM folder approval</title>
  <meta charset="utf-8"><h1>Choose CRM Client Files</h1>
  <p id="status">Select only the existing, private CRM Client Files folder.</p>
  <script src="https://apis.google.com/js/api.js"></script>
  <script>
    gapi.load('picker', () => {
      const view = new google.picker.DocsView(google.picker.ViewId.FOLDERS)
        .setIncludeFolders(true).setSelectFolderEnabled(true);
      new google.picker.PickerBuilder().setAppId('${app}').setDeveloperKey('${key}')
        .setOAuthToken(${JSON.stringify(grant.access_token).replaceAll('<', '\\u003c')}).addView(view)
        .setCallback(async (data) => {
          if (data.action === google.picker.Action.PICKED) {
            const status = document.getElementById('status');

            if (data.docs.length !== 1 || data.docs[0].id !== '${root}') {
              status.textContent = 'Incorrect folder. Reload this page to try again.';
              return;
            }

            const result = await fetch('/verify/${capability}', { method: 'POST' });
            status.textContent = await result.text();
          }
        }).build().setVisible(true);
    });
  </script></html>`;
}

server.on('request', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'strict-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');

  if (req.headers.host !== new URL(origin).host || busy || !req.url.startsWith('/')) {
    res.writeHead(403).end();
    return;
  }

  const url = new URL(req.url, origin);
  busy = true;

  try {
    if (!used && req.method === 'GET' && url.pathname === '/callback' &&
        url.searchParams.get('state') === state && url.searchParams.get('code')) {
      used = true;
      const result = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
        body: new URLSearchParams({
          client_id: installed.client_id, client_secret: installed.client_secret, redirect_uri: redirect,
          code: url.searchParams.get('code'), code_verifier: verifier, grant_type: 'authorization_code',
        }),
      });
      const candidate = await result.json();

      if (!result.ok || !candidate.refresh_token || !candidate.access_token ||
          candidate.scope?.split(' ').sort().join(' ') !== scopes.join(' ')) {
        throw new Error('Check grant');
      }

      grant = candidate;
      const profile = await read('https://gmail.googleapis.com/gmail/v1/users/me/profile?fields=emailAddress');
      const directory = await read('https://gmail.googleapis.com/gmail/v1/users/me/labels/' + label);

      if (profile.emailAddress !== owner || directory.name !== 'CRM Support' || directory.type !== 'user') {
        throw new Error('Wrong identity or label');
      }

      res.writeHead(303, { Location: '/select/' + capability }).end();
      return;
    }

    if (grant && req.method === 'GET' && url.pathname === '/select/' + capability) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(picker());
      return;
    }

    if (grant && req.method === 'POST' && req.headers.origin === origin && url.pathname === '/verify/' + capability) {
      await inspectFolder(read, root, parent, 'CRM Client Files');
      const values = {
        CRM_WORKSPACE_GOOGLE_ID: installed.client_id, CRM_WORKSPACE_GOOGLE_SECRET: installed.client_secret,
        CRM_WORKSPACE_GOOGLE_REFRESH: grant.refresh_token,
      };
      await writeFile('.env.crm-workspace.local', Object.entries(values).map(([name, value]) =>
        name + '=' + JSON.stringify(value)).join('\n') + '\n', { flag: 'wx', mode: 0o600 });
      grant = null;
      res.end('Verified. Close this tab. Sync remains off until production setup is completed.');
      clearTimeout(timer);
      server.close();
      return;
    }

    res.writeHead(403).end();
  } catch {
    grant = null;
    res.writeHead(400).end('Verification failed. Check Google settings and local file availability, then restart.');
    clearTimeout(timer);
    server.close();
  } finally {
    busy = false;
  }
});

console.log('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
  client_id: installed.client_id, redirect_uri: redirect, response_type: 'code', state,
  code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
  scope: scopes.join(' '), access_type: 'offline', prompt: 'consent', login_hint: owner,
}));
