// @vitest-environment node
import { expect, it } from 'vitest';
import { readyJourney } from './journey-fixture.js';
import { acceptMilestone, publishedMilestones } from './costs.js';

it('records five days and six distinct hours without duplicate time', () => {
  const { act, row } = readyJourney();

  for (let i = 1; i <= 5; i++) {
    const entry = { date: '2027-01-0' + i, ref: 'entry' + i, value: '1', kind: 'day' };
    expect(act('cost', entry)).toBe(true);
    expect(act('cost', { ...entry, ref: 'extra' })).toBe(false);
  }

  expect(act('cost', { date: '2027-01-08', ref: 'six', value: '6', kind: 'hours' })).toBe(true);
  expect(row.deal.costs.reduce((total, cost) => total + cost.amount, 0)).toBe(205000);
});

it('invalidates prior versions and isolates deployments and private notes', () => {
  const { act, row } = readyJourney();
  const demo = { demo: 'call001', notes: 'private evidence' };
  act('milestone', demo);
  act('publish');
  const first = row.deal.milestones[0].hash;
  act('milestone', demo);
  act('publish');
  expect(() => acceptMilestone(row.deal, first, row.deal.member.agreement, 1)).toThrow();
  expect(JSON.stringify(publishedMilestones(row.deal))).not.toMatch(/private|evidence|cost/);
  expect(act('acceptDemo')).toBe(true);
  act('deploy', { version: 'a', health: 'healthy' });
  act('deploy', { version: 'b', health: 'down' });
  expect(act('rollback')).toBe(true);
  expect(row.deal.deployment.version).toBe('a');
  expect(readyJourney().row.deal.deployment).toBeUndefined();
});

it('requires enhancement pricing and client acceptance', () => {
  const { act } = readyJourney();
  expect(act('task', { title: 'Add dashboard', price: '500', kind: 'enhancement', impact: 'Two days' })).toBe(true);
  expect(act('done0')).toBe(false);
  expect(act('change0')).toBe(true);
  expect(act('done0')).toBe(true);
});
