import { check } from './commercial.js';

// Explicit sandbox only. No scheduled calls, email dispatch or live keys.
export function sandboxStripe(key, request = fetch) {
  check(/^(sk|rk)_test_[a-zA-Z0-9]+$/.test(key));

  async function post(path, fields, operation) {
    const result = await request('https://api.stripe.com/v1/' + path, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: {
        Authorization: 'Bearer ' + key, 'Stripe-Version': '2026-11-18.endive',
        'Idempotency-Key': operation, 'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(fields),
    });
    check(result.ok);
    const data = await result.json();
    check(data.livemode === false && data.id);
    return data;
  }

  async function customer(deal) {
    check(deal.signature && !deal.hold);
    const account = await post('customers', { email: deal.contact, 'metadata[agreement]': deal.id }, deal.id + '-customer');
    return account.id;
  }

  async function hostedInvoice(deal, bill) {
    check(deal.signature && deal.invoices.includes(bill) && bill.status === 'open' && !deal.hold && deal.customer);
    const draft = await post('invoices', {
      customer: deal.customer, collection_method: 'send_invoice', days_until_due: '14',
      auto_advance: 'false', pending_invoice_items_behavior: 'exclude', 'metadata[agreement]': deal.id,
    }, bill.key + '-invoice');
    check(/^in_\w+$/.test(draft.id) && draft.customer === deal.customer);
    await post('invoiceitems', {
      customer: deal.customer, invoice: draft.id, amount: bill.amount, currency: 'gbp', description: bill.kind,
    }, bill.key + '-item');
    const final = await post('invoices/' + draft.id + '/finalize', { auto_advance: 'false' }, bill.key + '-final');
    check(final.id === draft.id && final.customer === deal.customer && final.amount_due === bill.amount &&
      final.currency === 'gbp' && new URL(final.hosted_invoice_url).origin === 'https://invoice.stripe.com');
    return { id: final.id, url: final.hosted_invoice_url };
  }

  return { customer, hostedInvoice };
}
