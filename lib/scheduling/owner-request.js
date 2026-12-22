import { createHmac, timingSafeEqual } from 'node:crypto';

export function ownerSignature(body, timestamp, secret) {
  return createHmac('sha256', secret)
    .update('crm-owner-booking-v2\n' + timestamp + '\n' + JSON.stringify(body))
    .digest('hex');
}

export function isOwnerBooking(headers, body, env = process.env) {
  const timestamp = headers.get('x-owner-time');
  const signature = headers.get('x-owner-booking');

  if (env.VERCEL_ENV !== 'production' || env.CRM_SYNC_ENABLED !== 'true' ||
      !env.CRM_SYNC_SECRET || env.CRM_SYNC_SECRET.length < 32 ||
      !['create', 'owner-questions'].includes(body.action) ||
      !/^\d{13}$/.test(timestamp) || Math.abs(Date.now() - Number(timestamp)) > 60000 ||
      !/^[a-f0-9]{64}$/.test(signature)) {
    return false;
  }

  const expected = ownerSignature(body, timestamp, env.CRM_SYNC_SECRET);
  return timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}
