import { after } from 'next/server';
import { receiveEvent } from '../../../../../packages/crm/server/events.js';
import { notifyBrief } from '../../../../../packages/crm/server/inbox.js';
import { sendAlert } from '../../../../../packages/crm/server/mail.js';
import { recordDatabase } from '../../workspace.js';

export async function POST(request) {
  if (process.env.CRM_RESEARCH_DEMO === 'true' || process.env.VERCEL_ENV !== 'production') {
    return new Response(null, { status: 404 });
  }

  if (process.env.CRM_RECEIVER_TEST_SECRET) {
    return receiveEvent(request, recordDatabase, process.env.CRM_RECEIVER_TEST_SECRET, true);
  }

  if (process.env.CRM_SYNC_ENABLED !== 'true') {
    return new Response(null, { status: 404 });
  }

  const response = await receiveEvent(request, recordDatabase, process.env.CRM_SYNC_SECRET);

  if (response.status === 204 && process.env.CRM_WORKSPACE_ENABLED === 'true' && process.env.CRM_MAILGUN_KEY) {
    after(async () => {
      try {
        await notifyBrief(recordDatabase(), sendAlert);
      } catch {
        console.error('Check owner reminder delivery');
      }
    });
  }

  return response;
}
