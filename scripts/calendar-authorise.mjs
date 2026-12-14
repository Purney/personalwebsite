import { createHash, randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';

const source = process.argv[2];

if (!source) {
  console.error('Supply the local path to a Google Desktop OAuth client JSON file.');
  process.exit(1);
}

const { installed } = JSON.parse(await readFile(source, 'utf8'));

if (!installed?.client_id || !installed.client_secret) {
  throw new Error('Use a Google Desktop OAuth client.');
}

const secret = () => randomBytes(32).toString('base64url');
const verifier = secret();
const state = secret();
const challenge = createHash('sha256').update(verifier).digest('base64url');
const scopes = ['calendar.events.owned', 'calendar.freebusy'].map((scope) => 'https://www.googleapis.com/auth/' + scope);

const server = createServer();
server.listen(0, '127.0.0.1');
await once(server, 'listening');

const redirect = 'http://127.0.0.1:' + server.address().port + '/callback';
const timer = setTimeout(() => server.close(), 300000);
let consumed = false;

server.on('request', async (request, response) => {
  const url = new URL(request.url, redirect);
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Referrer-Policy', 'no-referrer');

  if (consumed || request.method !== 'GET' || url.pathname !== '/callback' ||
    url.searchParams.get('state') !== state || !url.searchParams.get('code')) {
    response.writeHead(400).end('No authorisation code accepted.');
    return;
  }

  consumed = true;

  try {
    const result = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      signal: AbortSignal.timeout(15000),
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: installed.client_id,
        client_secret: installed.client_secret,
        redirect_uri: redirect,
        code: url.searchParams.get('code'),
        code_verifier: verifier,
      }),
    });
    const token = await result.json();

    if (!result.ok || !token.refresh_token || !scopes.every((scope) => token.scope?.split(' ').includes(scope))) {
      throw new Error('Missing calendar consent');
    }

    const settings = {
      GOOGLE_CLIENT_ID: installed.client_id,
      GOOGLE_CLIENT_SECRET: installed.client_secret,
      GOOGLE_REFRESH_TOKEN: token.refresh_token,
      BOOKING_SECRET: secret(),
      CRON_SECRET: secret(),
    };
    const env = Object.entries(settings).map(([name, value]) => name + '=' + JSON.stringify(value)).join('\n');

    await writeFile('.env.booking.local', env + '\n', { flag: 'wx', mode: 0o600 });
    response.end('Saved local settings. Close this tab and follow the booking setup guide.');
    console.log('Created .env.booking.local. Keep it private.');
  } catch {
    response.writeHead(400).end('Could not save credentials. Check consent and whether .env.booking.local already exists.');
    process.exitCode = 1;
  } finally {
    clearTimeout(timer);
    server.close();
  }
});

const parameters = new URLSearchParams({
  client_id: installed.client_id,
  redirect_uri: redirect,
  login_hint: process.env.BOOKING_CALENDAR_ID || 'hello@william-purnell.com',
  response_type: 'code',
  scope: scopes.join(' '),
  access_type: 'offline',
  prompt: 'consent',
  state,
  code_challenge: challenge,
  code_challenge_method: 'S256',
});

console.log('Open in your browser within five minutes. Verify the calendar owner before accepting.');
console.log('https://accounts.google.com/o/oauth2/v2/auth?' + parameters);
