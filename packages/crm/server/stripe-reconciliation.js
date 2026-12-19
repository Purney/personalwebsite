import { check, digest } from './commercial.js';

const prefix = 'sandbox-binding:';
const receiptPrefix = 'sandbox-receipt:';
const stages = ['deposit', 'balance', 'monthly'];
const hash = /^[a-f0-9]{64}$/;

// Only trusted server code creates a binding. Provider metadata corroborates it
// but is never allowed to select an agreement or create a membership.
export function paymentPlan(deal, stage) {
  const version = deal.versions.at(-1);
  const terms = deal.terms;
  check(stages.includes(stage) && !deal.hold && deal.id && terms.agreement === deal.id &&
    terms.currency === 'gbp' && digest(terms) === version.hash && digest(version.terms) === version.hash &&
    deal.approval?.hash === version.hash && deal.signature?.hash === version.hash &&
    deal.signature.signer === deal.contact && Number.isSafeInteger(deal.signature.at) &&
    deal.signature.at >= deal.approval.at && deal.signature.at < terms.expires &&
    Number.isSafeInteger(terms[stage]) && terms[stage] > 0 && /^cus_[a-zA-Z0-9_-]+$/.test(deal.customer));

  const agreement = digest(deal.id);
  const customerHash = digest(deal.customer);
  const reference = digest(['sandbox-v1', agreement, version.hash, customerHash, stage]);

  return {
    _id: prefix + digest([agreement, stage]), agreement, quoteHash: version.hash, customerHash,
    reference, stage, amountPence: terms[stage], signedAt: deal.signature.at,
  };
}

// MongoDB's unique _id prevents replacing a stage on retry or concurrent issue.
export async function bindPayment(db, plan, id) {
  check((plan.stage === 'monthly' ? /^sub_[a-zA-Z0-9]+$/ : /^in_[a-zA-Z0-9]+$/).test(id));
  const binding = { ...plan, providerHash: digest(id) };
  const records = db.collection('preferences');
  await records.updateOne({ _id: plan._id }, { $setOnInsert: binding }, { upsert: true });
  check(await records.findOne(binding));
}

function group(rows, key) {
  const groups = new Map();

  for (const row of rows) {
    const id = key(row);

    if (!groups.has(id)) {
      groups.set(id, []);
    }

    groups.get(id).push(row);
  }

  return groups;
}

function matches(plan, row) {
  return plan && stages.includes(plan.stage) && hash.test(plan.reference) &&
    row.reference === plan.reference && row.customerHash === plan.customerHash &&
    row.amountPence === plan.amountPence && row.created * 1000 >= plan.signedAt - 999 &&
    (plan.stage === 'monthly' ? row.subscriptionHash === plan.providerHash &&
      ['subscription_create', 'subscription_cycle'].includes(row.billingReason)
      : !row.subscriptionHash && row.objectHash === plan.providerHash);
}

// Rebuild from immutable evidence so a reversal may arrive before its invoice.
// A paid snapshot never overrides a review flag or a conflicting payment.
export function reconcilePayments(bindings, receipts) {
  const plans = group(bindings, (row) => row.providerHash);
  const invoices = group(receipts.filter((row) => row.type.startsWith('invoice.')), (row) => row.objectHash);
  const payments = group(receipts.filter((row) => row.type === 'invoice.paid' && row.paidInFull && row.paymentHash),
    (row) => row.paymentHash);
  const reversals = group(receipts.filter((row) => row.type.startsWith('charge.')), (row) => row.paymentHash);
  const rows = [];

  for (const [invoice, events] of invoices) {
    const paid = events.filter((row) => row.type === 'invoice.paid');
    const evidence = paid[0] ?? events[0];
    const candidates = plans.get(evidence.subscriptionHash || invoice) || [];
    const plan = candidates.length === 1 ? candidates[0] : null;
    const matched = events.every((row) => matches(plan, row));
    const paymentIds = new Set(paid.map((row) => row.paymentHash).filter(Boolean));
    const changes = [...paymentIds].flatMap((id) => reversals.get(id) || []);
    const refunded = Math.max(0, ...changes.map((row) => row.refundedPence || 0));
    const disputed = changes.some((row) => row.type.startsWith('charge.dispute.'));
    const voided = events.some((row) => row.type === 'invoice.voided');
    const failure = events.some((row) => row.type === 'invoice.payment_failed');
    const conflict = paid.length > 0 && (voided || paymentIds.size !== 1 ||
      paid.some((row) => !row.paidInFull || !hash.test(row.paymentHash)) ||
      [...paymentIds].some((id) => payments.get(id)?.some((row) => row.objectHash !== invoice)));
    let state = 'Pending';

    if (disputed || refunded || conflict || events.some((row) => row.reviewRequired)) {
      state = disputed ? 'Dispute review' : refunded ? 'Refund review' : 'Payment review';
    } else if (voided) {
      state = 'Void';
    } else if (failure && evidence.subscriptionHash) {
      state = 'Renewal review';
    } else if (paid.length) {
      state = matched ? 'Matched' : 'Unmatched payment';
    } else if (failure) {
      state = 'Payment failed';
    }

    rows.push({
      invoice, stage: matched ? plan.stage : null, agreement: matched ? plan.agreement : null,
      quoteHash: matched ? plan.quoteHash : null,
      reason: evidence.billingReason, amount: evidence.amountPence, state, refunded,
      unpaidRenewal: matched && state === 'Renewal review' && !paid.length && !voided,
      received: Math.max(...events.concat(changes).map((row) => row.received.getTime())),
    });
  }

  const unmatchedReversals = [...reversals.keys()].filter((key) => !payments.has(key)).length;
  const matchedPence = rows.reduce((sum, row) => sum + (row.state === 'Matched' ? row.amount : 0), 0);

  return { rows: rows.sort((a, b) => b.received - a.received), matchedPence, unmatchedReversals };
}

export const reconcileSandbox = reconcilePayments;

export async function sandboxReport(db) {
  const records = await db.collection('preferences').find({
    _id: { $regex: '^sandbox-(binding|receipt):[a-f0-9]{64}$' },
  }).limit(5001).toArray();
  check(records.length <= 5000);

  return reconcileSandbox(records.filter((row) => row._id.startsWith(prefix)),
    records.filter((row) => row._id.startsWith(receiptPrefix)));
}
