// @vitest-environment node
import { createHmac } from 'node:crypto';
import { expect, it } from 'vitest';
import { journey, terms } from './journey-fixture.js';
import { reconcile, sign, stripeEvent, day, settled } from './commercial.js';
import { sandboxStripe } from './stripe.js';

it('requires approval after repricing, rejects expired and superseded signatures and locks prices', () => {
  const { board, act, row } = journey(false);
  expect(act('revise', { ...terms, monthly: '349' })).toBe(false);
  expect(act('revise', terms)).toBe(true);
  expect(act('approve')).toBe(true);
  const old = row.deal.approval.hash;
  expect(act('revise', { ...terms, setup: '3000' })).toBe(true);
  expect(act('sign')).toBe(false);
  act('approve');
  expect(() => sign(row.deal, old, row.deal.contact, board.now)).toThrow();
  board.now += 14 * day;
  expect(act('sign')).toBe(false);
  const paid = journey();
  expect(paid.row.deal.terms).toMatchObject({ deposit: 137500, balance: 137500, monthly: 35000 });
  expect(paid.act('revise', terms)).toBe(false);
  expect(paid.act('refund-0')).toBe(true);
  expect(settled(paid.row.deal, 'deposit')).toBe(false);
});

it('verifies sandbox signature, customer, amount, event time and idempotency', () => {
  const { board, row: { deal } } = journey();
  const secret = 'whsec_' + 'x'.repeat(30);
  const time = board.now / 1000;
  const event = { id: 'evt_replay', type: 'invoice.paid', created: time, livemode: false, data: { object: {
    id: deal.invoices[0].id, customer: deal.customer, amount_due: 137500, amount_paid: 137500,
    amount_remaining: 0, status: 'paid', currency: 'gbp', metadata: { agreement: deal.id },
  } } };
  const raw = Buffer.from(JSON.stringify(event));
  const mac = createHmac('sha256', secret).update(time + '.').update(raw).digest('hex');
  const signature = 't=' + time + ',v1=' + mac;

  expect(() => stripeEvent(raw, signature + '0', secret, board.now)).toThrow();
  expect(() => stripeEvent(raw, signature, secret, board.now + day)).toThrow();
  expect(() => reconcile(deal, { ...event, data: { object: { ...event.data.object, amount_paid: 1 } } })).toThrow();
  expect(reconcile(deal, stripeEvent(raw, signature, secret, board.now))).toBe(true);
  expect(reconcile(deal, event)).toBe(false);
  expect(() => sandboxStripe('sk_live_invalid')).toThrow();
});

it('finalises only an isolated draft invoice with stable request keys', async () => {
  const { row: { deal } } = journey();
  const bill = deal.invoices[0];
  bill.status = 'open';
  bill.paid = 0;
  const keys = [];
  let reference;
  const api = sandboxStripe('sk_test_fixture', async (_, init) => {
    reference ??= init.body.get('metadata[crm_reference]');
    keys.push(init.headers['Idempotency-Key']);
    return Response.json({ id: 'in_test', livemode: false, metadata: { crm_reference: reference },
      amount_due: bill.amount, customer: deal.customer,
      currency: 'gbp', hosted_invoice_url: 'https://invoice.stripe.com/example' });
  });
  await api.hostedInvoice(deal, bill);
  await api.hostedInvoice(deal, bill);
  expect(keys.slice(0, 3)).toEqual(keys.slice(3));
});
