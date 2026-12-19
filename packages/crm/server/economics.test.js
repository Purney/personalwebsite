// @vitest-environment node
import { it, expect } from 'vitest';
import { digest } from './commercial.js';
import { economics } from './economics.js';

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
