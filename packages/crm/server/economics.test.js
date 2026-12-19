// @vitest-environment node
import { it, expect } from 'vitest';
import { digest } from './commercial.js';
import { economics } from './economics.js';

it('separates approved capacity, paid service cash and outstanding failed collections', () => {
  const row = {
    quote: { id: 'one', signature: { hash: 'v1' } },
    project: {
      tasks: [{ approval: { at: 1 }, estimates: [{ hours: 4 }, { hours: 8 }] }, { estimates: [{ hours: 12 }] }],
      plan: { hours: 30 },
      costs: [{ kind: 'hours', minutes: 600, amount: 50000 }, { kind: 'hosting', amount: 10000 }],
    },
  };
  const deposit = { agreement: digest('one'), quoteHash: 'v1', state: 'Matched', stage: 'deposit', amount: 137500 };
  const monthly = { ...deposit, stage: 'monthly', amount: 35000 };
  const report = { rows: [deposit, { ...deposit, stage: 'balance' }, monthly] };
  expect(economics(row, report)).toMatchObject({
    remaining: 28, recurring: 35000, contribution: 250000, cash: 310000, costs: 60000, margin: 81,
  });
  const failed = { ...monthly, state: 'Renewal review', unpaidRenewal: true };
  report.rows.push(failed);
  expect(economics(row, report)).toMatchObject({ pending: 35000, cash: 310000, contribution: null });
  failed.unpaidRenewal = false;
  expect(economics(row, report)).toMatchObject({ pending: 0, review: true, recurring: 35000 });
});

it('isolates signed cash, keeps exceptions out of margins and counts full days once', () => {
  const row = { quote: { id: 'one', signature: { hash: 'v1' } }, project: {
    costs: [{ kind: 'day', amount: 35000, minutes: 1440 }, { kind: 'fees', amount: 5000 }],
    plan: { hours: 10 },
  } };
  const item = { agreement: digest('one'), quoteHash: 'v1', stage: 'deposit', state: 'Matched', amount: 70000 };
  const report = { rows: [item, { ...item, agreement: digest('two') }, { ...item, quoteHash: 'old' }] };
  expect(economics(row, report)).toMatchObject({ cash: 70000, contribution: 30000, margin: 43, hourly: 10000, remaining: 3 });
  report.rows.push({ ...item, stage: 'monthly', state: 'Renewal review' });
  expect(economics(row, report).contribution).toBeNull();
  expect(economics(row, null).contribution).toBeNull();
});
