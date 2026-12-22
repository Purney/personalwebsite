import { createHmac, timingSafeEqual } from 'node:crypto';
import { appointments } from '@/lib/booking';

export class BookingError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function requireBooking(condition, status = 400, message = 'Please check the booking details.') {
  if (!condition) {
    throw new BookingError(status, message);
  }
}

export function configured() {
  if (process.env.VERCEL_ENV === 'preview' && (!process.env.BOOKING_SITE_URL ||
    !process.env.BOOKING_CALENDAR_ID || process.env.BOOKING_CALENDAR_ID.toLowerCase() === 'hello@william-purnell.com')) {
    return false;
  }

  if (process.env.BOOKING_SITE_URL && !/^https:\/\/[a-z0-9.-]+$/i.test(process.env.BOOKING_SITE_URL)) {
    return false;
  }

  return Boolean(
    process.env.MONGODB_URI &&
    process.env.MONGODB_DB &&
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET &&
    process.env.GOOGLE_REFRESH_TOKEN &&
    process.env.MAILGUN_API_KEY &&
    process.env.NEXT_PUBLIC_SITE_KEY &&
    process.env.RECAPTCHA_SECRET_KEY &&
    process.env.BOOKING_SECRET?.length >= 32 &&
    process.env.CRON_SECRET?.length >= 32,
  );
}

export function digest(value) {
  return createHmac('sha256', process.env.BOOKING_SECRET).update(value).digest('hex');
}

export function matches(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);

  return left.length === right.length && timingSafeEqual(left, right);
}

function signedToken(call, purpose) {
  const value = [call.id, call.revision, call.starts_at.getTime()].join('.');

  return value + '.' + digest(purpose + ':' + value);
}

export function manageToken(call) {
  return signedToken(call, 'manage');
}

export function preparationAccess(call, owner = false) {
  if (!Object.hasOwn(appointments, call.kind) || call.preparationSent ||
      (!owner && call.questions && call.questions !== 'client')) {
    return {};
  }

  return { preparationToken: signedToken(call, owner ? 'owner-prepare' : 'prepare') };
}

export function verifyToken(token, purpose = 'manage') {
  const message = 'This link is invalid or expired. Use your most recent confirmation email.';
  requireBooking(typeof token === 'string' && /^[a-f0-9]{32}\.\d+\.\d{13}\.[a-f0-9]{64}$/.test(token), 403, message);

  const [id, revision, time, signature] = token.split('.');
  const expected = digest(purpose + ':' + [id, revision, time].join('.'));
  requireBooking(matches(signature, expected) && Number(time) > Date.now(), 403, message);

  return { id, revision: Number(revision) };
}

function field(value, limit, optional = false) {
  requireBooking(typeof value === 'string' && value.length <= limit && !/[\u0000-\u001f<>]/.test(value));
  requireBooking(optional || value.trim().length > 0);

  return value.trim();
}

export function readGuest(body) {
  requireBooking(typeof body.kind === 'string' && Object.hasOwn(appointments, body.kind));
  requireBooking(typeof body.requestId === 'string' && /^[a-f0-9]{32}$/.test(body.requestId));

  const email = field(body.email, 254).toLowerCase();
  const zone = field(body.zone, 80);
  requireBooking(/^[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email));
  requireBooking(zone === 'UTC' || /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){1,2}$/.test(zone));

  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
  } catch {
    throw new BookingError(400, 'Select a valid timezone.');
  }

  return {
    email,
    zone,
    name: field(body.name, 100),
    company: field(body.company, 120, true),
    topic: field(body.topic, 500),
  };
}

export async function verifyHuman(token) {
  requireBooking(typeof token === 'string' && token.length > 0 && token.length <= 4096);
  const response = await fetch('https://www.google.com/recaptcha/api/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: process.env.RECAPTCHA_SECRET_KEY, response: token }),
    signal: AbortSignal.timeout(6000),
  });
  const result = await response.json();
  const hosts = ['www.william-purnell.com', 'william-purnell.com', process.env.VERCEL_URL].filter(Boolean);

  requireBooking(response.ok && result.success === true && hosts.includes(result.hostname), 403, 'Please repeat verification.');
}
