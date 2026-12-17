// @vitest-environment node
import { expect, it } from 'vitest';
import { applyProject, projectVersion } from './live-project.js';
import { day, digest } from './commercial.js';

export function projectCase() {
  const terms = {
    agreement: 'one', customer: '<Company>', offer: 'detail', hourly: 5000, daily: 35000,
    monthly: 35000, setup: 275000, balance: 137500, acceptance: 'Search', response: 'One day',
  };
  const hash = digest(terms);
  const row = {
    _id: 'booking:' + '1'.repeat(32), outcome: 'client', contactId: 'person', status: 'confirmed',
    sales: { stage: 'won' }, quote: { contact: 'person', versions: [{ terms, hash }], approval: { hash } },
  };
  const now = Date.UTC(2027, 0, 31);
  const act = (action, fields = {}, at = now) => {
    row.project = applyProject(row, new URLSearchParams({ version: projectVersion(row), action, ...fields }), at);
  };

  act('start', { confirmed: 'yes' });
  return { row, act, now };
}

function readyCase() {
  const state = projectCase();
  const { act, row } = state;

  for (const index of row.project.inputs.keys()) {
    act('received', { index });
    act('approved', { index });
  }

  act('ready');
  return state;
}

function handoverCase() {
  const state = readyCase();
  const { act, row } = state;
  act('release', { build: 'v1', health: 'healthy' });
  act('demo', { build: 'v1', title: 'Review', decision: 'Accepted' });
  const hash = row.project.milestones[0].hash;
  expect(() => act('final', { hash: 'old', evidence: 'Ext' })).toThrow();
  act('final', { hash, evidence: 'Ext' });
  const fields = { training: 'Done', support: 'IT', evidence: 'REF' };
  expect(() => act('handover', fields)).toThrow();
  act('handover', { ...fields, confirmed: 'yes' });
  expect(() => act('handover', { ...fields, confirmed: 'yes' })).toThrow();
  return state;
}

it('records a checked handover without fabricating a provider subscription', () => {
  const { row, now } = handoverCase();
  expect(row.project.reviewDue).toBe(now + 30 * day);
  expect(row.project.subscription).toBeUndefined();
});

it('tracks work, deployment history and costs without double counting', () => {
  const { act, row } = readyCase();
  act('task', { title: 'Test', kind: 'Build' });
  act('done', { index: 0 });
  act('release', { build: 'one', health: 'healthy' });
  act('release', { build: 'two', health: 'down' });
  expect(row.project.deployment.rollback).toBe('one');
  const entry = { value: '1.5', kind: 'hours', date: '2027-01-30', ref: 'Build' };
  act('cost', entry);
  expect(row.project.costs[0].amount).toBe(7500);
  expect(() => act('cost', entry)).toThrow();
});

it('locks readiness until inputs are reviewed and never grants portal membership', () => {
  const { row, act } = projectCase();
  expect(() => act('ready')).toThrow();
  const version = projectVersion(row);
  act('received', { index: 0 });
  expect(() => act('approved', { index: 0, version })).toThrow();
  act('rejected', { index: 0, reason: 'Incomplete' });
  expect(() => act('waived', { index: 0 })).toThrow();
  expect(row.project.member).toBeUndefined();
  const ready = readyCase();
  expect(ready.row.project.ready.target).toBe(ready.now + 42 * day);
  row.quote.hold = true;
  expect(() => act('received', { index: 0 })).toThrow();
});
