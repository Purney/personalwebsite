import { receiveEvent } from '../../../../../packages/crm/server/events.js';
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

  return receiveEvent(request, recordDatabase, process.env.CRM_SYNC_SECRET);
}
