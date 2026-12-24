import { reviewDatabases } from '../../../../../packages/crm/server/database-review.js';
import { timingSafeEqual } from 'node:crypto';
import { expireClientAccess } from '../../../../../packages/crm/server/client-area.js';
import { cleanupDevices } from '../../../../../packages/crm/server/native-auth.js';
import { remindInvitations } from '../../../../../packages/crm/server/client-mail.js';
import { deploymentHealth } from '../../../../../packages/crm/server/deployment-health.js';
import { notifyDestination } from '../../../../../packages/crm/server/bank-security.js';
import { notifyBrief, notifyOwner } from '../../../../../packages/crm/server/inbox.js';
import { sendAlert } from '../../../../../packages/crm/server/mail.js';
import { dailyReviews } from '../../../../../packages/crm/server/live-sales.js';
import { recordDatabase } from '../../workspace.js';
import { syncWorkspace } from '../../../../../packages/crm/server/workspace-sync.js';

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
    const db = recordDatabase();
    const results = await Promise.allSettled([
      reviewDatabases(db),
      notifyDestination(db, sendAlert), notifyOwner(db, sendAlert), notifyBrief(db, sendAlert), syncWorkspace(db), expireClientAccess(db), remindInvitations(db),
      cleanupDevices(db), deploymentHealth(db).finally(() => dailyReviews(db, sendAlert)),
    ]);

    if (results.some((result) => result.status === 'rejected')) {
      return new Response(null, { status: 503, headers });
    }

    return new Response(null, { status: 204, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
