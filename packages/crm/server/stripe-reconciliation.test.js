// @vitest-environment node
import { expect, it } from 'vitest';
import { digest } from './commercial';
import { paymentPlan, reconcileSandbox } from './stripe-reconciliation';

function fixture() {
  const deal = { id: 'sample', contact: 'fictional', customer: 'cus_example' };
  const terms = {
    agreement: deal.id, currency: 'gbp', expires: 50000, setup: 400001,
    deposit: 200000, balance: 200001, monthly: 41000,
  };
  const hash = digest(terms);
  Object.assign(deal, {
    terms, versions: [{ hash, terms }], approval: { hash, at: 1000 },
    signature: { at: 2000, hash, signer: deal.contact },
  });
  const plan = { ...paymentPlan(deal, 'balance'), providerHash: digest('in_balance') };
  const paid = {
    type: 'invoice.paid', objectHash: plan.providerHash, created: 3, received: new Date(),
    amountPence: 200001, customerHash: plan.customerHash, reference: plan.reference,
    paidInFull: true, paymentHash: digest('pi_one'),
  };

  return { plan, paid, deal };
}

it('matches a custom price only with the exact customer, invoice, version and stage', () => {
  const { deal, paid, plan } = fixture();
  expect(reconcileSandbox([plan], [paid, paid]).matchedPence).toBe(200001);

  for (const change of [
    { amountPence: 200000 }, { reference: paymentPlan(deal, 'deposit').reference },
    { customerHash: digest('cus_wrong') }, { objectHash: digest('in_other') },
    { created: 0 }, { paidInFull: false }, { reference: undefined }, { paymentHash: null },
  ]) {
    expect(reconcileSandbox([plan], [{ ...paid, ...change }]).matchedPence).toBe(0);
  }

  deal.terms.balance++;
  expect(() => paymentPlan(deal, 'balance')).toThrow();
});

it('never counts duplicate payment intents or invoices with conflicting evidence', () => {
  const { paid, plan } = fixture();

  for (const conflict of [
    { ...paid, objectHash: digest('another') }, { ...paid, paymentHash: digest('another') },
    { ...paid, type: 'invoice.voided' },
  ]) {
    expect(reconcileSandbox([plan], [conflict, paid]).matchedPence).toBe(0);
  }
});

it('handles reversals before settlement and cumulative refunds without double counting', () => {
  const { paid, plan } = fixture();
  const partial = { type: 'charge.refunded', paymentHash: paid.paymentHash, refundedPence: 100, received: new Date() };
  const full = { ...partial, refundedPence: paid.amountPence };
  const dispute = { ...partial, type: 'charge.dispute.closed', disputeStatus: 'won', refundedPence: 0 };
  expect(reconcileSandbox([plan], [partial, full]).unmatchedReversals).toBe(1);

  for (const events of [[paid, partial, full], [full, paid, partial]]) {
    const result = reconcileSandbox([plan], events);
    expect(result.matchedPence).toBe(0);
    expect(result.rows[0]).toMatchObject({ state: 'Refund review', refunded: paid.amountPence });
  }

  expect(reconcileSandbox([plan], [dispute, paid]).rows[0].state).toBe('Dispute review');
});

it('keeps failed renewals in review even after a successful retry', () => {
  const { deal, paid } = fixture();
  const plan = { ...paymentPlan(deal, 'monthly'), providerHash: digest('sub_example') };
  const renewal = {
    ...paid, subscriptionHash: plan.providerHash, reference: plan.reference,
    billingReason: 'subscription_cycle', amountPence: plan.amountPence,
  };
  const failure = { ...renewal, type: 'invoice.payment_failed', paidInFull: false };
  expect(reconcileSandbox([plan], [renewal]).matchedPence).toBe(41000);

  for (const events of [[failure], [renewal, failure], [failure, renewal]]) {
    const result = reconcileSandbox([plan], events);
    expect(result.rows[0].state).toBe('Renewal review');
    expect(result.rows[0].unpaidRenewal).toBe(events.length === 1);
    expect(result.matchedPence).toBe(0);
  }
});
