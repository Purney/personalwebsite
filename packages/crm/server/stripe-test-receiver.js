import { stripeEvent, check, digest } from './commercial.js';
import { boundedBytes } from './recording-review.js';

const types = ['invoice.created', 'invoice.finalized', 'invoice.payment_failed', 'invoice.paid', 'invoice.voided'];

// Isolated provider check. Never resolve a contact, create a payment or grant access.
export async function sandboxReceipt(request, connect, env, transport = fetch) {
  const key = env.CRM_STRIPE_SANDBOX_KEY;
  const secret = env.CRM_STRIPE_SANDBOX_WEBHOOK;
  const reply = (status) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

  if (env.VERCEL_ENV !== 'production' || !/^rk_test_[a-zA-Z0-9]+$/.test(key) ||
      !/^whsec_[a-zA-Z0-9]{18,}$/.test(secret)) {
    return reply(404);
  }

  let event;

  try {
    const raw = await boundedBytes(request.body, 1000000);
    event = stripeEvent(raw, request.headers.get('stripe-signature'), secret, Date.now());
    check(!event.account && !event.context && types.includes(event.type) && Number.isSafeInteger(event.created));
  } catch {
    return reply(400);
  }

  const invoice = event.data?.object;

  if (invoice?.object !== 'invoice' || invoice.livemode !== false || !/^in_[a-zA-Z0-9]+$/.test(invoice.id) ||
      invoice.currency !== 'gbp' || invoice.amount_due !== 137500 || !/^cus_[a-zA-Z0-9]+$/.test(invoice.customer)) {
    return reply(204);
  }

  try {
    const db = connect();
    const receipts = db.collection('preferences');
    const identity = { _id: 'sandbox-receipt:' + digest(event.id) };

    if (await receipts.findOne(identity)) {
      return reply(204);
    }

    const result = await transport('https://api.stripe.com/v1/invoices/' + invoice.id, {
      headers: { Authorization: 'Bearer ' + key }, redirect: 'error', cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    check(result.ok);
    const current = await result.json();
    check(current.livemode === false && current.id === invoice.id && current.customer === invoice.customer &&
      current.amount_due === invoice.amount_due && current.currency === 'gbp');

    await receipts.updateOne(identity, { $setOnInsert: {
      received: new Date(), type: event.type, objectHash: digest(invoice.id),
      paidInFull: event.type === 'invoice.paid' && invoice.status === 'paid' && invoice.amount_paid === 137500 &&
        invoice.amount_remaining === 0 && !invoice.paid_out_of_band && current.status === 'paid' &&
        current.amount_paid === 137500 && current.amount_remaining === 0 && !current.paid_out_of_band,
    } }, { upsert: true });

    return reply(204);
  } catch {
    return reply(503);
  }
}
