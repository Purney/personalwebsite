// @vitest-environment node
import { expect, it } from 'vitest';
import { digest } from '../../../packages/crm/server/commercial.js';
import { invitationHtml } from '../../../packages/crm/server/client-mail.js';
import { clientPanel } from './portal/client.js';
import { nextStep } from './pipeline.js';

const terms = { signing: 'manual', deposit: 137500, balance: 137500, monthly: 35000 };
const hash = digest(terms);
const row = {
  _id: 'booking:' + 'a'.repeat(32), outcome: 'client', status: 'confirmed', contactId: 'contact',
  sales: { stage: 'won' }, quote: { id: 'agreement', contact: 'contact', versions: [{ terms, hash }],
    approval: { hash }, signature: { hash } },
};
const rows = Object.keys(terms).slice(1).map((stage) => ({
  agreement: digest('agreement'), quoteHash: hash, stage, amount: terms[stage], state: 'Matched',
}));

it('keeps manual signing, won status and matched payments separate', () => {
  expect(nextStep({ ...row, sales: { stage: 'proposed' } }).action).toBe('Review sale outcome');
  expect(nextStep(row, null).action).toBe('Review billing');
  expect(nextStep(row, { rows: [], bindings: [] }).action).toBe('Prepare deposit invoice');
  expect(nextStep(row, { rows: [], bindings: [rows[0]] }).label).toBe('Deposit outstanding');
  expect(nextStep(row, { rows: [{ ...rows[0], amount: 1 }] }).action).toBe('Review billing');
  expect(nextStep(row, { rows, unmatchedReversals: 1 }).action).toBe('Review billing');
  expect(nextStep(row, { rows }).action).toBe('Start onboarding');
  const pending = { hash, member: {}, inputs: [{ status: 'received' }, { status: 'approved' }] };
  expect(nextStep({ ...row, project: pending }, { rows })).toMatchObject({
    label: 'Onboarding · 1 awaiting review', action: 'Review submissions', href: expect.stringContaining('#onboarding'),
  });
  const project = { hash, inputs: [], ready: true, finalAccepted: true };
  expect(nextStep({ ...row, project }, { rows: rows.slice(0, 1) }).action).toBe('Review balance');
  expect(nextStep({ ...row, project }, { rows: rows.slice(0, 2) }).action).toBe('Review subscription');
  expect(nextStep({ ...row, project }, { rows }).action).toBe('Review handover');
  expect(nextStep({ ...row, project: { ...project, handover: {} } }, { rows }).action).toBe('Manage support');
});

it('shows actionable client tasks without disclosing private controls to readers', () => {
  const view = { requests: [], messages: [], demo: { label: 'Drawing search', hash }, support: true };
  const html = clientPanel(view);
  expect(html).toContain('href="#demo"');
  expect(html).toContain('Submit decision');
  expect(clientPanel({ ...view, reader: true })).not.toContain('<form');
  expect(clientPanel({ ...view, documentsOnly: true })).not.toContain('Request support');
  expect(clientPanel({ ...view, demo: null })).toContain('href="#support"');
});

it('distinguishes submitted information from approval, updates and demo decisions', () => {
  const view = { messages: [], requests: [], documents: [], tickets: [], milestones: [], inputs: [] };
  const show = (...statuses) => clientPanel({ ...view, requests: statuses.map((status) => ({
    title: 'Sample', status, requested: ['requested', 'rejected'].includes(status),
  })) });
  const submitted = show('received', 'approved', 'received', 'waived');
  expect(submitted).toContain('3 of 3 items submitted');
  expect(submitted).toContain('William will review your information');
  expect(submitted).not.toContain('href="#milestones"');
  expect(submitted).not.toContain('Checklist approved');
  expect(show('received', 'requested')).toContain('1 of 2 items submitted');
  expect(show('received', 'rejected')).toContain('Update needed');
  expect(show('approved', 'waived')).toContain('Checklist approved');
  expect(show()).not.toContain('<progress');
  const sample = clientPanel({ ...view, preview: true, milestones: [{ title: 'Setup' }],
    requests: Array.from({ length: 3 }, () => ({ title: 'Drawing', status: 'submitted' })) });
  expect(sample).toContain('Information submitted');
  expect(sample).toContain('No replies are sent for review');
  expect(sample).toContain('href="#milestones"');
  expect(sample).toContain('id="milestones"');
  expect(clientPanel({ ...view, demo: { label: 'Demo', decision: { value: 'Request changes' } } }))
    .toContain('William will review the changes you requested');
});

it('keeps codes out of links and rejects unexpected welcome markup', () => {
  const code = 'a'.repeat(22);
  expect(invitationHtml(code)).toContain('href="https://www.william-purnell.com/portal#activate"');
  expect(invitationHtml(code)).not.toMatch(/href="[^"]*aaaaaaaa/);
  expect(() => invitationHtml('<unsafe>')).toThrow();
});
