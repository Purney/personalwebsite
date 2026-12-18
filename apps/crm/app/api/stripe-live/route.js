import { liveReceipt } from '../../../../../packages/crm/server/stripe-live.js';
import { recordDatabase } from '../../workspace.js';

export async function POST(request) {
  return liveReceipt(request, recordDatabase, process.env);
}
