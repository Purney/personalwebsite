// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { POST } from './route';
import { GET } from './cron/route';
import { database } from '@/lib/scheduling/store';
import { calendar } from '@/lib/scheduling/google';

vi.mock('@/lib/booking', () => ({
  nativeBooking: true,
  appointments: { general: { title: 'General' } },
}));
vi.mock('@/lib/mailgun', () => ({ sendEmail: vi.fn() }));
vi.mock('@/lib/scheduling/google', () => ({ calendar: vi.fn() }));
vi.mock('@/lib/scheduling/store', async (original) => ({
  ...await original(),
  database: vi.fn(async () => ({ collection: () => ({ findOneAndUpdate: async () => ({ hits: 1 }) }) })),
}));

function post(body, type = 'application/json', origin = 'https://example.org') {
  return POST(new Request(origin + '/api/booking', {
    method: 'POST',
    headers: { 'Content-Type': type },
    body: JSON.stringify(body),
  }));
}

beforeEach(() => {
  for (const key of [
    'NEXT_PUBLIC_SITE_KEY', 'MONGODB_URI', 'MONGODB_DB', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET',
    'GOOGLE_REFRESH_TOKEN', 'RECAPTCHA_SECRET_KEY', 'BOOKING_SECRET', 'CRON_SECRET', 'MAILGUN_API_KEY',
  ]) {
    vi.stubEnv(key, 'x'.repeat(40));
  }

  vi.stubEnv('VERCEL_ENV', 'development');
  vi.stubEnv('BOOKING_SITE_URL', '');
  vi.stubEnv('BOOKING_SANDBOX_CALENDAR', '');
});

it('keeps the sandbox off in production and on hosted deployments', async () => {
  vi.stubEnv('BOOKING_SANDBOX', 'true');
  vi.stubEnv('MONGODB_URI', '');
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('VERCEL', '');
  const slots = () => post({ action: 'slots' }, 'application/json', 'http://localhost:3000');

  expect((await slots()).status).toBe(503);
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('VERCEL', '1');
  expect((await slots()).status).toBe(503);
  vi.stubEnv('VERCEL', '');
  expect((await post({ action: 'slots' })).status).toBe(403);
  vi.stubEnv('BOOKING_SANDBOX', '');
  expect((await slots()).status).toBe(503);
});

it('simulates local bookings without live credentials, storage or Calendar', async () => {
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('BOOKING_SANDBOX', 'true');
  vi.stubEnv('MONGODB_URI', '');
  const local = (body) => post(body, 'application/json', 'http://localhost:3000');
  const { slots, sandbox } = await (await local({ action: 'slots' })).json();
  expect(sandbox).toBe(true);

  const booking = {
    action: 'create', kind: 'general', name: 'Test', company: '', topic: 'CRM', zone: 'UTC',
    email: 'test@example.com', start: slots[0], requestId: 'a'.repeat(32),
  };
  const created = await (await local(booking)).json();
  expect(created.status).toBe('confirmed');
  expect((await local(booking)).status).toBe(409);

  const moved = await (await local({ action: 'move', token: created.testToken, start: slots[1] })).json();
  expect(moved.status).toBe('confirmed');
  expect((await local({ action: 'inspect', token: created.testToken })).status).toBe(403);
  expect(await (await local({ action: 'cancel', token: moved.testToken })).json()).toMatchObject({ status: 'cancelled' });
  expect(database).not.toHaveBeenCalled();
  expect(calendar).not.toHaveBeenCalled();
});

it('filters local times with Calendar and rechecks conflicts without writing events', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2027, 0, 1));
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('BOOKING_SANDBOX', 'true');
  vi.stubEnv('BOOKING_SANDBOX_CALENDAR', 'true');
  const local = (body) => post(body, 'application/json', 'http://localhost:3000');
  const busy = vi.fn().mockResolvedValue([]);
  const write = vi.fn();
  calendar.mockResolvedValue({ busy, write });

  const { slots } = await (await local({ action: 'slots' })).json();
  busy.mockResolvedValue([[slots[0], slots[1]]]);
  const filtered = await (await local({ action: 'slots' })).json();
  expect(filtered.calendarPreview).toBe(true);
  expect(filtered.slots).not.toContain(slots[0]);
  expect(filtered.slots).toContain(slots[1]);

  const result = await local({
    action: 'create', kind: 'general', name: 'Test', company: '', topic: 'CRM', zone: 'UTC',
    email: 'test@example.com', start: slots[0], requestId: 'a'.repeat(32),
  });
  expect(result.status).toBe(409);
  expect(write).not.toHaveBeenCalled();
  expect(database).not.toHaveBeenCalled();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('rejects unconfigured previews and malformed or oversized bodies before accessing providers', async () => {
  vi.stubEnv('VERCEL_ENV', 'preview');
  expect((await post({ action: 'slots' })).status).toBe(503);
  expect((await post({ action: 'unknown' })).status).toBe(400);
  expect((await post({ action: 'slots' }, 'text/plain')).status).toBe(415);
  expect((await post({ value: 'x'.repeat(16385) })).status).toBe(413);
  expect(database).not.toHaveBeenCalled();
});

it('rejects invalid management and worker credentials', async () => {
  expect((await post({ action: 'cancel', token: 'invalid' })).status).toBe(403);
  expect((await GET(new Request('https://example.org/api/booking/cron'))).status).toBe(401);
  expect(calendar).not.toHaveBeenCalled();
});

it('requires a successful site-specific CAPTCHA before contacting Calendar', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ success: true, hostname: 'other.example' })));
  const result = await post({
    action: 'create', kind: 'general', name: 'Test', company: '', topic: 'CRM', zone: 'UTC',
    email: 'test@example.com', captcha: 'mock', start: Date.now(), requestId: 'a'.repeat(32),
  });

  expect(result.status).toBe(403);
  expect(calendar).not.toHaveBeenCalled();
});
