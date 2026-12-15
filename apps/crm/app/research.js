import { ownerDraft } from '../../../packages/crm/server/research-reminder.js';
import { examples } from '../preview/examples.js';
import { samplePage } from '../preview/page.js';
import { syntheticWorkflow } from '../preview/providers.js';
import { sampleContext } from '../preview/questionnaires.js';
import { ownerPage } from './dashboard.js';

const now = Date.parse('2026-12-15T10:00:00Z');

export async function researchPage(id) {
  const item = examples.find((example) => example.id === id);

  if (!item) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
  }

  const { answers, context } = sampleContext(item, null, 'reset');
  const start = now + item.hours * 3600000;
  const brief = await syntheticWorkflow(now)({ ...item, start, answers, context });
  const row = ownerDraft({
    _id: item.id, practice: item.lead.name, attendee: item.lead.attendee, start, brief, context,
    reminder: { state: 'draft', due: Math.max(now, start - 86400000) },
  });

  return ownerPage(samplePage(row));
}
