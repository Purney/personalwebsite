import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { guestEmail } from './guest-email';
import { manageToken, preparationAccess } from './security';
import { day, hour } from './times';
import { nextMessage } from './worker';

const call = {
  id: 'a'.repeat(32),
  revision: 1,
  kind: 'detail',
  state: 'confirmed',
  sent: ['confirm'],
  guest: { name: 'Alex Morgan', zone: 'Europe/London', topic: 'Private topic' },
  starts_at: new Date('2030-06-04T10:00:00Z'),
  meet: 'https://meet.google.com/abc-test-def',
};

beforeEach(() => {
  vi.stubEnv('BOOKING_SECRET', 'test'.repeat(10));
  vi.stubEnv('BOOKING_SITE_URL', 'https://booking.example');
});

it.each(['confirm', 'day'])('links directly to guest questions only when requested in %s', (message) => {
  const link = '/manage#questions=' + preparationAccess(call).preparationToken;
  const email = guestEmail({ ...call, questions: 'client' }, message);

  for (const body of [email.text, email.html]) {
    expect(body).toContain(link);
    expect(body).toContain('/manage#' + manageToken(call));
  }

  for (const questions of ['skip', 'owner']) {
    const { text, html } = guestEmail({ ...call, questions }, message);
    expect(text + html).not.toContain('questions=');
    expect(text.match(/\/manage#/g)).toHaveLength(1);
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
});

it.each(['general', 'audit', 'detail'])('includes safe meeting details and service-specific copy for %s', (kind) => {
  for (const message of ['confirm', 'day', 'hour']) {
    const { html, text, subject } = guestEmail({ ...call, kind }, message);
    const document = new DOMParser().parseFromString(html, 'text/html');
    const links = [...document.links].map((link) => link.href);
    expect(links[0]).toBe(call.meet);
    expect(links.at(-1)).toBe('https://booking.example/manage#' + manageToken(call));
    expect(subject).toContain({ general: 'automation', audit: 'architecture', detail: 'drawing search' }[kind]);

    for (const body of [text, document.body.textContent]) {
      expect(body).toContain('Hi Alex,');
      expect(body).toContain('11:00 (Europe/London)');
      expect(body).toContain('30 minutes');
      expect(body).not.toContain('Private topic');
      const action = { detail: 'Personalise my demo', audit: 'Personalise my consultation', general: 'Personalise my call' };
      expect(body.includes(action[kind])).toBe(message !== 'hour');
    }

    expect(text).toContain(call.meet);
    expect(text).toContain(manageToken(call));
    expect(document.querySelector('img, script, form')).toBeNull();
  }
});

it.each(['general', 'audit'])('thanks prepared %s guests without repeating the form prompt', (kind) => {
  const { html, text } = guestEmail({ ...call, kind, preparationSent: true }, 'day');

  for (const body of [html, text]) {
    expect(body).toContain('Thanks.');
    expect(body).not.toContain('Personalise my');
  }
});

it('recognises rescheduling and completed preparation without repeating the form prompt', () => {
  const moved = { ...call, revision: 2, preparationSent: true };
  const email = guestEmail(moved, 'confirm');
  expect(email.subject).toContain('New time confirmed');
  expect(email.html).toContain(manageToken(moved));
  expect(email.html).not.toContain(manageToken(call));

  for (const message of ['confirm', 'day']) {
    const { html, text } = guestEmail(moved, message);

    for (const body of [html, text]) {
      expect(body).toContain('Thanks for sharing');
      expect(body).not.toContain('Personalise my demo');
    }
  }
});

it('cancels without sharing active links and offers the matching new booking', () => {
  const { text, html } = guestEmail(call, 'cancel');

  for (const body of [text, html]) {
    expect(body).toContain('https://booking.example/book/detail');
    expect(body).not.toContain('/manage');
    expect(body).not.toContain(call.meet);
    expect(body).toContain('cancelled');
  }
});

it('escapes guest text and rejects an unexpected meeting destination', () => {
  const guest = { ...call.guest, name: '<img>&' };
  expect(guestEmail({ ...call, guest }, 'confirm').html).toContain('Hi &lt;img&gt;&amp;,');
  expect(() => guestEmail({ ...call, meet: 'https://elsewhere.example' }, 'hour')).toThrow();
});

it('keeps the 24-hour and one-hour schedule and skips stale reminders', () => {
  const start = Number(call.starts_at);
  expect(nextMessage(call, start - 2 * day)).toEqual({ name: 'day', at: start - day });
  expect(nextMessage(call, start - hour)).toEqual({ name: 'hour', at: start - hour });
  expect(nextMessage(call, start)).toBeNull();
  expect(nextMessage({ ...call, sent: ['confirm', 'day', 'hour'] }, start - hour)).toBeNull();
});
