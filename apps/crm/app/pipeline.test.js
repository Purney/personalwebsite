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

it('keeps codes out of links and rejects unexpected welcome markup', () => {
  const code = 'a'.repeat(22);
  expect(invitationHtml(code)).toContain('href="https://www.william-purnell.com/portal#activate"');
  expect(invitationHtml(code)).not.toMatch(/href="[^"]*aaaaaaaa/);
  expect(() => invitationHtml('<unsafe>')).toThrow();
});
