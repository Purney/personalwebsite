import { stripeEvent, check, digest } from './commercial.js';
import { boundedBytes } from './recording-review.js';

const types = ['invoice.created', 'invoice.finalized', 'invoice.payment_failed', 'invoice.paid', 'invoice.voided'];
const reversals = ['charge.refunded', 'charge.dispute.created', 'charge.dispute.closed'];
const implementationPence = 137500;
const servicePence = 35000;

function referenceFor(invoice) {
  const value = subscriptionId(invoice)
    ? invoice.parent?.subscription_details?.metadata?.crm_reference
    : invoice.metadata?.crm_reference;

  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) ? value : null;
}

function subscriptionId(invoice) {
  const id = invoice.parent?.subscription_details?.subscription ?? invoice.subscription;

  if (typeof id !== 'string' || !/^sub_[a-zA-Z0-9]+$/.test(id) ||
      (invoice.parent && invoice.parent.type !== 'subscription_details') ||
      !['subscription_create', 'subscription_cycle'].includes(invoice.billing_reason)) {
    return null;
  }

  return id;
}

async function readStripe(path, key, transport) {
  const response = await transport('https://api.stripe.com/v1/' + path, {
    headers: { Authorization: 'Bearer ' + key }, redirect: 'error', cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  check(response.ok);
  const value = await response.json();
  check(value.livemode === false);
  return value;
}

export async function reversalReceipt(event, read, live) {
  const item = event.data?.object;
  const refund = event.type === 'charge.refunded';

  if (item?.livemode !== live || item.currency !== 'gbp' ||
      (refund ? item.object !== 'charge' || !/^ch_[a-zA-Z0-9]+$/.test(item.id)
        : item.object !== 'dispute' || !/^d[up]_[a-zA-Z0-9]+$/.test(item.id))) {
    return null;
  }

  const current = await read((refund ? 'charges/' : 'disputes/') + item.id);
  check(current.id === item.id && current.object === item.object && current.currency === 'gbp' &&
    current.amount === item.amount && Number.isSafeInteger(current.amount) && current.amount > 0);

  if (!refund) {
    check(current.charge === item.charge && /^ch_[a-zA-Z0-9]+$/.test(current.charge));
  }

  const charge = refund ? current : await read('charges/' + current.charge);
  check(charge.object === 'charge' && charge.currency === 'gbp' && charge.paid === true &&
    charge.id === (refund ? item.id : item.charge) && current.amount <= charge.amount);

  if (!Number.isSafeInteger(charge.amount) || charge.amount <= 0 || !/^pi_[a-zA-Z0-9]+$/.test(charge.payment_intent)) {
    return null;
  }

  check(!item.payment_intent || item.payment_intent === charge.payment_intent);
  check(!current.payment_intent || current.payment_intent === charge.payment_intent);

  if (refund) {
    check(Number.isSafeInteger(item.amount_refunded) && item.amount_refunded > 0 &&
      Number.isSafeInteger(current.amount_refunded) && current.amount_refunded >= item.amount_refunded &&
      current.amount_refunded <= charge.amount);
  } else {
    check(typeof current.status === 'string' && /^[a-z_]{1,48}$/.test(current.status));
  }

  return {
    received: new Date(), type: event.type, objectHash: digest(item.id), paymentHash: digest(charge.payment_intent),
    reviewRequired: true, paidInFull: false,
    ...(refund ? { refundedPence: current.amount_refunded, eventRefundedPence: item.amount_refunded }
      : { disputedPence: current.amount, disputeStatus: current.status }),
  };
}

// Only the single-payment sandbox scenario is supported. A manually marked invoice is insufficient.
export function verifiedPayment(invoice, live = false) {
  const payments = invoice.payments;

  if (payments?.has_more !== false || !Array.isArray(payments.data)) {
    return false;
  }

  const paid = payments.data.filter((item) => item.status === 'paid');
  const payment = paid[0];

  return paid.length === 1 && payment.object === 'invoice_payment' && payment.livemode === live &&
    payment.invoice === invoice.id && payment.currency === 'gbp' && payment.amount_paid === invoice.amount_due &&
    payment.payment?.type === 'payment_intent' && /^pi_[a-zA-Z0-9]+$/.test(payment.payment.payment_intent);
}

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
    check(!event.account && !event.context && (types.includes(event.type) || reversals.includes(event.type)) &&
      Number.isSafeInteger(event.created));
  } catch {
    return reply(400);
  }

  const invoice = event.data?.object;

  if (types.includes(event.type) && (invoice?.object !== 'invoice' || invoice.livemode !== false ||
      !/^in_[a-zA-Z0-9]+$/.test(invoice.id) || invoice.currency !== 'gbp' ||
      !Number.isSafeInteger(invoice.amount_due) || invoice.amount_due <= 0 ||
      (!referenceFor(invoice) && invoice.amount_due !== implementationPence &&
        (invoice.amount_due !== servicePence || !subscriptionId(invoice))) ||
      !/^cus_[a-zA-Z0-9]+$/.test(invoice.customer))) {
    return reply(204);
  }

  try {
    const db = connect();
    const receipts = db.collection('preferences');
    const identity = { _id: 'sandbox-receipt:' + digest(event.id) };

    if (await receipts.findOne(identity)) {
      return reply(204);
    }

    if (reversals.includes(event.type)) {
      const receipt = await reversalReceipt(event, (path) => readStripe(path, key, transport), false);

      if (receipt) {
        await receipts.updateOne(identity, { $setOnInsert: receipt }, { upsert: true });
      }

      return reply(204);
    }

    const expand = event.type === 'invoice.paid' ? '?expand%5B%5D=payments' : '';
    const current = await readStripe('invoices/' + invoice.id + expand, key, transport);
    check(current.livemode === false && current.id === invoice.id && current.customer === invoice.customer &&
      current.amount_due === invoice.amount_due && current.currency === 'gbp');

    const subscription = subscriptionId(invoice);
    const reference = referenceFor(invoice);
    check(subscriptionId(current) === subscription && referenceFor(current) === reference);

    if (subscription) {
      check(subscriptionId(current) === subscription && current.billing_reason === invoice.billing_reason);
    }

    const verified = event.type === 'invoice.paid' && invoice.status === 'paid' && invoice.amount_paid === invoice.amount_due &&
      invoice.amount_remaining === 0 && !invoice.paid_out_of_band && current.status === 'paid' &&
      current.amount_paid === current.amount_due && current.amount_remaining === 0 && !current.paid_out_of_band &&
      verifiedPayment(current);
    const payment = verified && current.payments.data.find((item) => item.status === 'paid');

    await receipts.updateOne(identity, { $setOnInsert: {
      received: new Date(), type: event.type, objectHash: digest(invoice.id),
      amountPence: invoice.amount_due, customerHash: digest(invoice.customer), created: event.created, reference,
      ...(subscription ? { subscriptionHash: digest(subscription), billingReason: invoice.billing_reason } : {}),
      ...(verified ? { paymentHash: digest(payment.payment.payment_intent) } : {}),
      paidInFull: verified,
    } }, { upsert: true });

    return reply(204);
  } catch {
    return reply(503);
  }
}
