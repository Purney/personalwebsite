import { check, digest, liveStripeEvent } from './commercial.js';
import { boundedBytes } from './recording-review.js';
import { reversalReceipt, verifiedPayment } from './stripe-test-receiver.js';
import { bankEvidence } from './bank.js';
import { reconcilePayments } from './stripe-reconciliation.js';

const invoiceTypes = ['invoice.finalized', 'invoice.paid', 'invoice.payment_failed', 'invoice.voided', 'invoice.marked_uncollectible'];
const reversals = ['charge.refunded', 'charge.dispute.created', 'charge.dispute.closed'];
const accountId = 'acct_1P45sgCLXFtDKPdP';

export function liveConfigured(env = process.env) {
  return env.VERCEL_ENV === 'production' && env.CRM_STRIPE_LIVE_ENABLED === 'true' &&
    /^rk_live_[A-Za-z0-9]{16,}$/.test(env.CRM_STRIPE_LIVE_KEY) &&
    /^whsec_[A-Za-z0-9]{18,}$/.test(env.CRM_STRIPE_LIVE_WEBHOOK) &&
    env.CRM_STRIPE_LIVE_WEBHOOK !== env.CRM_STRIPE_SANDBOX_WEBHOOK;
}

export async function liveApi(env, transport = fetch) {
  check(liveConfigured(env));

  async function request(path, fields, operation) {
    check(!fields || (operation && (path === 'checkout/sessions'
      ? env.CRM_STRIPE_LIVE_CHECKOUT === 'true'
      : env.CRM_STRIPE_LIVE_INVOICES === 'true' && ['invoices', 'invoiceitems'].includes(path))));
    const response = await transport('https://api.stripe.com/v1/' + path, {
      method: fields ? 'POST' : 'GET', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: 'Bearer ' + env.CRM_STRIPE_LIVE_KEY, 'Stripe-Version': '2026-11-18.endive',
        ...(fields ? { 'Idempotency-Key': operation, 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      },
      body: fields ? new URLSearchParams(fields) : undefined,
    });
    check(response.ok);
    const data = await response.json();
    check(path === 'account' || data.livemode === true);
    return data;
  }

  const account = await request('account');
  check(account.object === 'account' && account.id === accountId && account.charges_enabled === true);
  return request;
}

export async function liveReport(db, session) {
  const records = await db.collection('preferences').find({
    _id: { $regex: '^live-(binding|receipt):[a-f0-9]{64}$' },
  }, { session }).limit(5001).toArray();
  check(records.length <= 5000);

  const report = reconcilePayments(records.filter((row) => row._id.startsWith('live-binding:')),
    records.filter((row) => row._id.startsWith('live-receipt:')));
  const invoices = await db.collection('preferences').find({
    _id: /^bank:/, source: { $exists: true },
  }, { session, projection: {
    source: 1, agreement: 1, quoteHash: 1, stage: 1, amount: 1, issued: 1, receipts: 1,
  } }).toArray();

  report.rows.push(...bankEvidence(invoices));
  return report;
}

function subscription(invoice) {
  return invoice.parent?.subscription_details?.subscription ?? invoice.subscription ?? null;
}

export async function invoiceEvidence(item, type, plan, read) {
  const current = await read('invoices/' + item.id + '?expand%5B%5D=payments');
  const monthly = plan.stage === 'monthly';
  check(current.id === item.id && current.object === 'invoice' && current.customer === item.customer &&
    digest(current.customer) === plan.customerHash && subscription(item) === subscription(current) &&
    digest(monthly ? subscription(current) : current.id) === plan.providerHash);
  const correct = [current, item].every((invoice) => invoice.currency === 'gbp' &&
    typeof invoice.customer_email === 'string' && digest(invoice.customer_email) === plan.recipient &&
    Number.isSafeInteger(invoice.created) && invoice.created === current.created &&
    invoice.created * 1000 >= plan.signedAt - 999 &&
    invoice.amount_due === plan.amountPence && invoice.total === plan.amountPence &&
    (monthly ? invoice.billing_reason === current.billing_reason &&
      ['subscription_create', 'subscription_cycle'].includes(invoice.billing_reason)
      : !subscription(invoice) && invoice.metadata?.crm_reference === plan.reference &&
        invoice.collection_method === 'send_invoice'));

  const verified = type === 'invoice.paid' && correct && [current, item].every((invoice) =>
    invoice.status === 'paid' && !invoice.paid_out_of_band && invoice.amount_remaining === 0 &&
    invoice.amount_paid === plan.amountPence) && verifiedPayment(current, true);
  const payment = verified && current.payments.data.find((entry) => entry.status === 'paid');

  return {
    type, received: new Date(), created: current.created, customerHash: plan.customerHash,
    reference: plan.reference, objectHash: digest(current.id), amountPence: plan.amountPence,
    reviewRequired: !correct || type === 'invoice.marked_uncollectible', paidInFull: verified,
    ...(monthly ? { subscriptionHash: plan.providerHash, billingReason: current.billing_reason } : {}),
    ...(verified ? { paymentHash: digest(payment.payment.payment_intent) } : {}),
  };
}

export async function liveReceipt(request, connect, env, transport = fetch) {
  const reply = (status) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

  if (!liveConfigured(env)) {
    return reply(404);
  }

  let event;

  try {
    const raw = await boundedBytes(request.body, 1000000);
    event = liveStripeEvent(raw, request.headers.get('stripe-signature'), env.CRM_STRIPE_LIVE_WEBHOOK, Date.now());
    check(!event.account && !event.context && event.data?.object?.livemode === true);
  } catch {
    return reply(400);
  }

  const item = event.data.object;
  const reversal = reversals.includes(event.type);

  const checkout = event.type === 'checkout.session.completed' && item.object === 'checkout.session' &&
    /^cs_live_[A-Za-z0-9]+$/.test(item.id);

  if (!checkout && !reversal && (!invoiceTypes.includes(event.type) || item.object !== 'invoice' || !/^in_[A-Za-z0-9]+$/.test(item.id))) {
    return reply(204);
  }

  try {
    const db = connect();
    const records = db.collection('preferences');
    const identity = { _id: 'live-receipt:' + digest(event.id) };

    if (await records.findOne(identity)) {
      return reply(204);
    }

    let evidence;

    if (checkout) {
      const pending = await records.findOne({ _id: 'live-checkout:' + digest(item.id) });

      if (pending) {
        const { completeCheckout } = await import('./live-billing.js');
        await completeCheckout(db, pending, await liveApi(env, transport));
      }

      return reply(204);
    }

    if (reversal) {
      const read = await liveApi(env, transport);
      evidence = await reversalReceipt(event, read, true);

      if (evidence) {
        const charge = event.type === 'charge.refunded' ? item : await read('charges/' + item.charge);
        check(item.charge === undefined || charge.id === item.charge);
        const binding = await records.findOne({ _id: /^live-binding:/, customerHash: digest(charge.customer) });

        if (!binding) {
          return reply(204);
        }
      }
    } else {
      const providerHash = digest(subscription(item) || item.id);
      const plan = await records.findOne({ _id: /^live-binding:/, providerHash });

      if (!plan) {
        return reply(204);
      }

      evidence = await invoiceEvidence(item, event.type, plan, await liveApi(env, transport));
    }

    if (evidence) {
      await records.updateOne(identity, { $setOnInsert: evidence }, { upsert: true });
    }

    return reply(204);
  } catch {
    return reply(503);
  }
}
