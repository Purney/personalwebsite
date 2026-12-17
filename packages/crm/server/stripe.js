import { check, digest, settled } from './commercial.js';
import { bindPayment, paymentPlan } from './stripe-reconciliation.js';

// Explicit sandbox only. No scheduled calls, email dispatch or live keys.
export function sandboxStripe(key, request = fetch, db) {
  check(/^(sk|rk)_test_[a-zA-Z0-9]+$/.test(key));

  async function call(path, fields, operation) {
    const result = await request('https://api.stripe.com/v1/' + path, {
      method: operation ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: {
        Authorization: 'Bearer ' + key, 'Stripe-Version': '2026-11-18.endive',
        ...(operation ? { 'Idempotency-Key': operation, 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      },
      body: operation ? new URLSearchParams(fields) : undefined,
    });
    check(result.ok);
    const data = await result.json();
    check(data.livemode === false && data.id);
    return data;
  }

  async function customer(deal) {
    check(deal.signature && !deal.hold && digest(deal.terms) === deal.signature.hash && deal.signature.signer === deal.contact);
    const account = await call('customers', {
      name: 'CRM reconciliation test', 'metadata[agreement]': digest(deal.id),
    }, deal.id + '-customer');
    check(/^cus_[a-zA-Z0-9]+$/.test(account.id) && !account.email);
    return account.id;
  }

  async function hostedInvoice(deal, bill) {
    check(deal.signature && deal.invoices.includes(bill) && bill.status === 'open' && !bill.paid && !deal.hold &&
      deal.customer && digest(deal.terms) === deal.signature.hash && ['deposit', 'balance'].includes(bill.kind) &&
      bill.key === deal.signature.hash + '-' + bill.kind && bill.amount === deal.terms[bill.kind] &&
      (bill.kind === 'deposit' || (settled(deal, 'deposit') && deal.finalAccepted)));
    const plan = paymentPlan(deal, bill.kind);
    const draft = await call('invoices', {
      // Email-free sandbox customer. Keep collection disabled through finalisation.
      customer: deal.customer, collection_method: 'charge_automatically',
      auto_advance: 'false', pending_invoice_items_behavior: 'exclude', 'metadata[crm_reference]': plan.reference,
    }, bill.key + '-invoice-v2');
    check(/^in_\w+$/.test(draft.id) && draft.customer === deal.customer &&
      draft.metadata?.crm_reference === plan.reference);

    if (db) {
      await bindPayment(db, plan, draft.id);
    }

    await call('invoiceitems', {
      customer: deal.customer, invoice: draft.id, amount: bill.amount, currency: 'gbp', description: bill.kind,
    }, bill.key + '-item');
    const final = await call('invoices/' + draft.id + '/finalize', { auto_advance: 'false' }, bill.key + '-final');
    check(final.id === draft.id && final.customer === deal.customer && final.amount_due === bill.amount &&
      final.metadata?.crm_reference === plan.reference &&
      final.currency === 'gbp' && new URL(final.hosted_invoice_url).origin === 'https://invoice.stripe.com');
    return { id: final.id, url: final.hosted_invoice_url };
  }

  async function subscribe(deal, priceId, method) {
    check(deal.subscription && !deal.hold && !deal.end && !deal.ended && deal.consent?.hash === deal.signature.hash &&
      digest(deal.terms) === deal.signature.hash && deal.consent.contact === deal.contact &&
      deal.subscription.key === deal.signature.hash + '-subscription' && settled(deal, 'deposit') && settled(deal, 'balance') &&
      /^price_\w+$/.test(priceId) && /^pm_\w+$/.test(method));

    const plan = paymentPlan(deal, 'monthly');
    const product = await call('prices/' + priceId);
    check(product.id === priceId && product.active === true && product.currency === 'gbp' &&
      product.unit_amount === deal.terms.monthly && product.recurring?.interval === 'month' &&
      product.recurring.interval_count === 1 && product.recurring.usage_type === 'licensed');
    const payment = await call('payment_methods/' + method);
    check(payment.id === method && payment.customer === deal.customer);

    const result = await call('subscriptions', {
      customer: deal.customer, 'items[0][price]': priceId, default_payment_method: method,
      payment_behavior: 'default_incomplete', collection_method: 'charge_automatically',
      'metadata[crm_reference]': plan.reference,
    }, deal.subscription.key);
    const price = result.items?.data?.[0]?.price;
    check(result.customer === deal.customer && result.items.data.length === 1 && price?.id === priceId &&
      price.currency === 'gbp' && price.unit_amount === deal.terms.monthly &&
      price.recurring?.interval === 'month' && price.recurring.interval_count === 1);

    if (db) {
      await bindPayment(db, plan, result.id);
    }

    return result.id;
  }

  return { customer, hostedInvoice, subscribe };
}
