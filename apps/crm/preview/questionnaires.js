import { combineContext, qualify } from '../../../packages/crm/server/research-context.js';

const samples = {
  'demo-detail': {
    kind: 'detail', storage: 'SharePoint or OneDrive', impact: 'We redraw it',
    folders: ['Project number'], file: ['Revision'], descriptions: ['Issue sheet'],
    sources: [{ field: 'Revision', locations: ['Issue sheet', 'Drawing title block'] }],
    format: 'PDF with selectable text', benefit: 'Fewer redraws',
    searches: '24', minutes: '15', target: '7', rate: '45',
  },
  'demo-audit': {
    kind: 'audit', steps: ['Project reporting', 'Timesheets and fees'], tools: ['Excel', 'Outlook'],
    impact: 'Manual checks', timing: 'Within 3 months', funding: 'Need a business case',
  },
  'demo-general': {
    kind: 'general', steps: ['Email arrives', 'Extract information', 'Update spreadsheet'],
    tools: ['Gmail', 'Xero'], impact: 'We redo the work', funding: 'Need a partner or manager to approve',
    minutes: '12', target: '10', frequency: '150', rate: '40',
  },
  'demo-unknown': { kind: 'general', steps: ['Custom text omitted'] },
};

export function sampleContext(example, previous, action, changes) {
  const { role, authority, budget, checked, pain } = example.answers;
  const initial = { role };

  if (authority) {
    initial.authority = authority;
  }

  if (budget) {
    initial.budget = budget;
  }

  if (example.id === 'demo-general') {
    initial.setupLimit = 350000;
  }

  if (example.id === 'demo-unknown') {
    initial.notes = pain;
  }

  const sample = samples[example.id];
  const guest = action === 'reset' ? qualify(sample.kind, sample) : previous.guest;
  const owner = action === 'reset' ? initial : changes ?? previous.owner;

  if (action === 'update') {
    const update = sample.kind === 'detail' ? { budget: '£3,000–£4,999' } : { timing: 'As soon as possible' };

    return combineContext(qualify(sample.kind, { ...sample, ...update }), owner, checked);
  }

  return combineContext(guest, owner, checked);
}
