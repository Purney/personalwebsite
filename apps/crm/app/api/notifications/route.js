import { timingSafeEqual } from 'node:crypto';
import { notifyOwner } from '../../../../../packages/crm/server/inbox.js';
import { sendAlert } from '../../../../../packages/crm/server/mail.js';
import { recordDatabase } from '../../workspace.js';

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  const headers = { 'Cache-Control': 'private, no-store' };

  if (process.env.CRM_RESEARCH_DEMO === 'true' ||
      process.env.VERCEL_ENV !== 'production' || process.env.CRM_WORKSPACE_ENABLED !== 'true' ||
      !process.env.CRM_MAILGUN_KEY || !secret || secret.length < 32) {
    return new Response(null, { status: 404, headers });
  }

  const actual = Buffer.from(request.headers.get('authorization') || '');
  const expected = Buffer.from('Bearer ' + secret);

  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return new Response(null, { status: 401, headers });
  }

  try {
    await notifyOwner(recordDatabase(), sendAlert);

    return new Response(null, { status: 204, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
