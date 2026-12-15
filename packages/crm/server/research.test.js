// @vitest-environment node
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { MongoClient } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { examples, simulatedDraft } from '../../../apps/crm/preview/examples.js';
import { page } from '../../../apps/crm/preview/page.js';
import { research } from './research.js';
import { briefStore } from './research-briefs.js';

const now = Date.parse('2026-12-15T10:00:00Z');
const hour = 3600000;
let cluster;
let client;
let store;

function sample(i) {
  const example = structuredClone(examples[i]);

  return { ...example, start: now + example.hours * hour };
}

function run({ lead, candidates, answers }, draft = simulatedDraft) {
  return research(lead, candidates, answers, draft);
}

beforeAll(async () => {
  cluster = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  client = await MongoClient.connect(cluster.getUri());
  store = briefStore(client.db('crm_research_synthetic'));
}, 120000);

afterAll(async () => {
  await client?.close();
  await cluster?.stop();
});

it('matches the right namesake and keeps filing evidence separate from approval and budget', () => {
  const item = sample(0);
  delete item.answers.authority;
  const result = run(item);

  expect(result.company.filing).toMatchObject({
    currency: 'GBP', turnover: 1850000, from: '2025-04-01', to: '2026-03-31',
    source: 'Example annual accounts', checked: '2026-12-15',
  });
  expect(result.facts.budget).toBeUndefined();
  expect(result.facts.authority).toBeUndefined();
  expect(result.questions.join(' ')).toContain('approve');
  expect(result.capacity).toMatchObject({ hours: 144, value: 6480 });

  item.lead.domain = item.candidates[1].domain;
  expect(run(item).company).toBeNull();
  delete item.lead.number;
  expect(run(item).company.number).toBe('00000002');
});

it('distinguishes missing turnover, conflicting accounts and zero turnover', () => {
  const item = sample(1);
  const filings = item.candidates[2].filings;
  expect(run(item).company.filing.turnover).toBeNull();
  expect(run(item).capacity).toBeNull();

  filings[0].turnover = 0;
  expect(run(item).company.filing.turnover).toBe(0);
  filings.push({ ...filings[0], turnover: 100 });
  expect(run(item).company.filing).toMatchObject({ turnover: null, conflict: true });
});

it.each(['detail', 'audit', 'general', 'discovery'])('suggests %s with constrained evidence', (offer) => {
  const index = ['detail', 'audit', 'general', 'discovery'].indexOf(offer);
  const result = run(sample(index));

  expect(result.recommendation.offer).toBe(offer);
  expect(result.recommendation.accepted).toBe(index < 3);
});

it('does not trust hostile answers, provider actions, invented evidence or provider failures', async () => {
  const item = sample(3);
  const provider = vi.fn();
  const result = run(item, provider);

  expect(provider).not.toHaveBeenCalled();
  expect(result.company).toBeNull();
  expect(result.recommendation.confidence).toBe('Low');
  const row = await store.refresh(item, now, provider);
  expect(page(row)).toContain('&lt;script&gt;');
  expect(page(row)).not.toContain('<script>');

  item.answers.need = 'drawings';
  provider.mockImplementation((input) => ({ ...simulatedDraft(input), action: 'email' }));
  expect(run(item, provider).recommendation.accepted).toBe(false);
  expect(provider).toHaveBeenCalledWith({ need: 'drawings', evidence: ['pain'] });
  expect(run(item, () => ({ offer: 'detail', confidence: 'Medium', evidence: ['revenue'] }))
    .recommendation.accepted).toBe(false);
  expect(run(item, () => {
    throw new Error('unavailable');
  }).recommendation.offer).toBe('detail');
});

it('prepares one draft at 24 hours, supersedes changed answers and cancels stale jobs', async () => {
  const item = sample(0);
  const due = now + 24 * hour;
  const first = await store.refresh(item, now);

  expect(first.reminder.due).toBe(due);
  expect(await store.prepareReminder(item.id, 1, due - 1)).toBeNull();
  const attempts = await Promise.all([1, 2].map(() => store.prepareReminder(item.id, 1, due)));
  expect(attempts.filter(Boolean)).toHaveLength(1);
  expect((await store.refresh(item, due)).reminder.state).toBe('draft');

  const updated = { ...item, revision: 2, answers: { ...item.answers, budget: 'Pending' } };
  expect((await store.refresh(updated, due)).brief.facts.budget).toBe('Pending');
  expect(await store.prepareReminder(item.id, 1, due)).toBeNull();
  const moved = await store.refresh({ ...updated, start: item.start + 48 * hour, revision: 3 }, due);
  expect(moved.reminder.due).toBe(due + 48 * hour);
  expect(await store.prepareReminder(item.id, 2, due)).toBeNull();

  await store.refresh({ ...item, cancelled: true, revision: 4 }, due);
  expect((await store.refresh(item, due)).brief).toBeNull();
  expect(await store.prepareReminder(item.id, 3, moved.reminder.due)).toBeNull();
  expect(await client.db('crm_research_synthetic').collection('briefs').countDocuments({ _id: item.id })).toBe(1);
});

it('drafts immediately for late calls and records reasoned overrides against a version', async () => {
  const item = sample(1);
  const row = await store.refresh(item, now);
  expect(row.reminder.due).toBe(now);
  const draft = await store.prepareReminder(item.id, 1, now);
  expect(draft.reminder.body).not.toContain(item.lead.attendee);
  await expect(store.override(item.id, 1, 'general', ' ', now)).rejects.toThrow();
  const decision = await store.override(item.id, 1, 'general', 'One workflow only', now);
  expect(decision.override.offer).toBe('general');

  const updated = await store.refresh({ ...item, revision: 2 }, now);
  expect(updated.override).toBeNull();
  expect(updated.decisions[0].reason).toBe('One workflow only');
  expect(await store.override(item.id, 1, 'audit', 'Stale', now)).toBeNull();
  expect(await store.prepareReminder(item.id, 2, item.start)).toBeNull();
});

it('refuses a non-rehearsal database', () => {
  expect(() => briefStore(client.db('other'))).toThrow();
});
