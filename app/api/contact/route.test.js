// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sendEmail } from '@/lib/mailgun';
import { detailService } from '@/lib/booking';
import { POST } from './route';

vi.mock('@/lib/mailgun', () => ({ sendEmail: vi.fn() }));

let requestId = 0;

function submit(overrides = {}) {
  return POST(new Request('http://localhost/api/contact', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-real-ip': String(++requestId) },
    body: JSON.stringify({
      email: 'client@example.com',
      name: 'Pat',
      service: detailService,
      message: 'Archive lookup',
      recaptchaToken: 'test',
      ...overrides,
    }),
  }));
}

beforeEach(() => {
  vi.stubEnv('NOTIFICATIONEMAIL', 'owner@example.com');
  vi.stubEnv('RECAPTCHA_SECRET_KEY', 'test');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ success: true })));
  sendEmail.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('limits streamed requests before verification and disables caching', async () => {
  const response = await submit({ message: '€'.repeat(6000) });
  expect(response.status).toBe(413);
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(fetch).not.toHaveBeenCalled();
  expect(sendEmail).not.toHaveBeenCalled();
});

it('notifies the owner before sending a matching scheduling link', async () => {
  expect((await submit()).status).toBe(200);
  expect(sendEmail.mock.calls[0][0]).toBe('owner@example.com');
  expect(sendEmail.mock.calls[1][0]).toBe('client@example.com');
  expect(sendEmail.mock.calls[1][2]).toContain('/book/detail');
});

it('does not acknowledge an undelivered lead', async () => {
  sendEmail.mockRejectedValueOnce(new Error('provider'));
  expect((await submit()).status).toBe(502);
  expect(sendEmail).toHaveBeenCalledTimes(1);
});

it('keeps a successful response if only the acknowledgement fails', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  sendEmail.mockResolvedValueOnce().mockRejectedValueOnce(new Error('provider'));
  expect((await submit()).status).toBe(200);
  expect(sendEmail).toHaveBeenCalledTimes(2);
});

it('fails closed during verification outages and rejects invalid services', async () => {
  fetch.mockRejectedValueOnce(new Error('timeout'));
  expect((await submit()).status).toBe(503);
  expect((await submit({ service: 'unknown' })).status).toBe(400);
  expect(sendEmail).not.toHaveBeenCalled();
});
