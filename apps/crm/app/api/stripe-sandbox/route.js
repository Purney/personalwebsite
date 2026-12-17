import { sandboxReceipt } from '../../../../../packages/crm/server/stripe-test-receiver.js';
import { recordDatabase } from '../../workspace.js';

export async function POST(request) {
  return sandboxReceipt(request, recordDatabase, process.env);
}
