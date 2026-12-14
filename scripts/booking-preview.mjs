import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseEnv } from 'node:util';

if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
  throw new Error('Booking preview is for local development only.');
}

const credentials = parseEnv(readFileSync('.env.booking.local', 'utf8'));
const env = {
  ...process.env,
  NEXT_PUBLIC_NATIVE_BOOKING: 'true',
  BOOKING_SANDBOX: 'true',
  BOOKING_SANDBOX_CALENDAR: 'true',
  BOOKING_CALENDAR_ID: 'hello@william-purnell.com',
  MONGODB_URI: '',
};

for (const key of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN']) {
  if (!credentials[key]) {
    throw new Error('Missing Google Calendar credentials in .env.booking.local.');
  }

  env[key] = credentials[key];
}

const next = createRequire(import.meta.url).resolve('next/dist/bin/next');
const result = spawnSync(process.execPath, [next, 'dev', '--hostname', 'localhost'], { env, stdio: 'inherit' });

if (result.error) {
  throw result.error;
}

process.exitCode = result.status ?? 1;
