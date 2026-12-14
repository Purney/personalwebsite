import { afterEach, expect, it, vi } from 'vitest';
import { appointmentKind, auditService, detailService } from './booking';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it('routes named packages and keeps non-architecture work separate', () => {
  const packages = [{ name: 'Sprint' }];
  expect(appointmentKind('Sprint', packages)).toBe('audit');
  expect(appointmentKind(auditService, packages)).toBe('audit');
  expect(appointmentKind(detailService, packages)).toBe('detail');
  expect(appointmentKind('Other', packages)).toBe('general');
});

it('rejects duplicate detail links and non-Calendly URLs', async () => {
  const detail = 'https://calendly.com/example/detail';
  vi.stubEnv('NEXT_PUBLIC_TECHNICAL_DETAIL_BOOKING_URL', detail);
  vi.stubEnv('NEXT_PUBLIC_BOOKING_URL', detail + '/');
  vi.stubEnv('NEXT_PUBLIC_ARCHITECTURE_AUDIT_BOOKING_URL', 'https://example.org/user/audit');
  const { appointments } = await import('./booking');

  expect(appointments.general.url).toBeNull();
  expect(appointments.audit.url).toBeNull();
  expect(appointments.detail.url).toBe(detail);
});

it('uses distinct configured events', async () => {
  vi.stubEnv('NEXT_PUBLIC_BOOKING_URL', 'https://calendly.com/example/general');
  vi.stubEnv('NEXT_PUBLIC_ARCHITECTURE_AUDIT_BOOKING_URL', 'https://calendly.com/example/audit');
  const { appointments } = await import('./booking');

  expect(appointments.general.url).toBe('https://calendly.com/example/general');
  expect(appointments.audit.url).toBe('https://calendly.com/example/audit');
});
