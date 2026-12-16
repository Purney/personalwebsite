// @vitest-environment node
import { expect, it } from 'vitest';
import { activeJourney, deliveredJourney } from './journey-fixture.js';
import { handover, nextMonth } from './billing.js';
import { sandboxStripe } from './stripe.js';

it('blocks unpaid, unauthorised or repeated handover', () => {
  const { act, row, board } = deliveredJourney();
  expect(row.deal.invoices[1].amount).toBe(137500);
  expect(() => handover(row.deal, board.now)).toThrow();
  act('pay-1');
  act('training', { contact: 'Support', training: 'Reviewed' });
  expect(act('handover')).toBe(false);
  expect(act('consent')).toBe(true);
  expect(act('handover')).toBe(true);
  expect(act('handover')).toBe(false);
  expect(row.deal.invoices[2].amount).toBe(35000);
});

it('flags failed renewals, prevents duplicate cycles and keeps service active', () => {
  const { board, row, act } = activeJourney();
  act('pay-2');
  board.now = row.deal.subscription.next;
  expect(act('renew')).toBe(true);
  expect(act('renew')).toBe(false);
  expect(act('fail0')).toBe(true);
  expect(row.deal.invoices[3].status).toBe('failed');
  expect(row.deal.ended).toBeUndefined();
  expect(act('pay-3')).toBe(true);
  expect(row.deal.invoices[3].paid).toBe(35000);
  expect(nextMonth(Date.UTC(2028, 0, 31))).toBe(Date.UTC(2028, 1, 29));
});

it('checks the returned sandbox subscription amount and cycle', async () => {
  const { row: { deal } } = activeJourney();
  const api = sandboxStripe('sk_test_mock', async () => Response.json({
    customer: deal.customer, livemode: false, id: 'sub_example', items: { data: [{ price: {
      currency: 'gbp', unit_amount: 35000, recurring: { interval: 'month', interval_count: 1 },
    } }] },
  }));
  expect(await api.subscribe(deal, 'price_example', 'pm_test')).toBe('sub_example');
});
