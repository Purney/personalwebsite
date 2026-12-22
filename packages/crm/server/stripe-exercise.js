import { approve, check, digest, invoice, revise, sign } from './commercial.js';
import { bindPayment, paymentPlan, reconcileSandbox, sandboxReport } from './stripe-reconciliation.js';
import { sandboxStripe } from './stripe.js';

const key = 'sandbox-exercise:v1';
const retryWindow = 23 * 3600000;

function example(now, id = 'crm-sandbox-exercise-v1') {
  const deal = {
    id, offer: 'detail', contact: 'fictional', versions: [], invoices: [],
  };
  revise(deal, {
    setup: '2750', monthly: '350', hourly: '50', daily: '350', scope: 'Synthetic payment check',
    acceptance: 'Fictional demo', inputs: 'None', exclusions: 'All real work', response: 'Test only', tax: 'Test only',
  }, now);
  approve(deal, now);
  sign(deal, deal.approval.hash, deal.contact, now);

  return deal;
}

// Prepare before creating a Stripe test-clock subscription. Keep this separate
// from the refund exercise, which deliberately has a reversed payment.
export function renewalPlan(customer, signedAt) {
  check(/^cus_[a-zA-Z0-9]+$/.test(customer) && Number.isSafeInteger(signedAt) && signedAt > 0);
  const deal = example(signedAt, 'crm-sandbox-renewal-v1');
  deal.customer = customer;
  return paymentPlan(deal, 'monthly');
}

// Only match an independently pinned test-clock run. Metadata alone cannot
// select the customer, subscription, invoice pair or signed agreement.
export async function verifyRenewal(db, fixture) {
  const { customer, signedAt, subscription, first, renewal, reference } = fixture;
  const plan = renewalPlan(customer, signedAt);
  check(plan.reference === reference && plan.amountPence === 35000 && /^sub_[a-zA-Z0-9]+$/.test(subscription) &&
    first !== renewal && [first, renewal].every((id) => /^in_[a-zA-Z0-9]+$/.test(id)));

  const records = db.collection('preferences');
  const evidence = await records.find({
    _id: { $regex: '^sandbox-receipt:[a-f0-9]{64}$' },
  }).limit(5001).toArray();
  check(evidence.length <= 5000);
  const binding = { ...plan, providerHash: digest(subscription) };
  const { rows } = reconcileSandbox([binding], evidence);
  const matches = (id, reason) => rows.some((row) => row.invoice === digest(id) &&
    row.agreement === plan.agreement && row.quoteHash === plan.quoteHash && row.state === 'Matched' &&
    row.stage === 'monthly' && row.amount === 35000 && row.reason === reason);

  if (!matches(first, 'subscription_create') || !matches(renewal, 'subscription_cycle')) {
    return false;
  }

  await bindPayment(db, plan, subscription);
  const report = await sandboxReport(db);
  const payments = report.rows.filter((row) => row.agreement === plan.agreement && row.state === 'Matched');
  return payments.length === 2 && payments.every((row) => row.amount === 35000 && row.quoteHash === plan.quoteHash);
}

export function nextExercise(run, rows) {
  if (!run?.deposit) {
    return 'deposit';
  }

  if (!run.balance && rows.some((row) => row.invoice === run.deposit && row.stage === 'deposit' &&
      row.state === 'Matched' && row.agreement === digest(run.deal.id))) {
    return 'balance';
  }

  return null;
}

export function exerciseRecord(db) {
  return db.collection('preferences').findOne({ _id: key });
}

// One fixed exercise per database. No caller-supplied prices, contacts, IDs or URLs.
export async function issueExample(db, actor, stage, env = process.env, transport = fetch) {
  check(actor && env.VERCEL_ENV === 'production' && /^rk_test_[a-zA-Z0-9]+$/.test(env.CRM_STRIPE_SANDBOX_KEY) &&
    /^whsec_[a-zA-Z0-9]{18,}$/.test(env.CRM_STRIPE_SANDBOX_WEBHOOK) && ['deposit', 'balance'].includes(stage));
  const records = db.collection('preferences');
  const now = Date.now();
  const api = sandboxStripe(env.CRM_STRIPE_SANDBOX_KEY, transport, db);

  if (stage === 'deposit') {
    await records.updateOne({ _id: key }, { $setOnInsert: { deal: example(now) } }, { upsert: true });
  }

  const run = await exerciseRecord(db);
  check(run && nextExercise(run, (await sandboxReport(db)).rows) === stage);
  const approval = stage + 'Approval';
  await records.updateOne({ _id: key, [approval]: { $exists: false } }, {
    $set: { [approval]: { actor, at: now } },
  });
  const current = await exerciseRecord(db);
  const deal = current.deal;
  check(!current[stage] && now - current[approval].at < retryWindow && deal.id === 'crm-sandbox-exercise-v1' &&
    deal.terms[stage] === 137500 && deal.contact === 'fictional');

  if (stage === 'deposit') {
    deal.customer = await api.customer(deal);
  } else {
    invoice(deal, 'deposit', 'fixture-deposit', current.depositApproval.at);
    Object.assign(deal.invoices[0], { status: 'paid', paid: deal.terms.deposit });
    deal.finalAccepted = true;
  }

  invoice(deal, stage, 'fixture-' + stage, current[approval].at);
  const result = await api.hostedInvoice(deal, deal.invoices.at(-1));
  const saved = await records.updateOne({ _id: key, [stage]: { $exists: false } }, {
    $set: { [stage]: digest(result.id), 'deal.customer': deal.customer },
  });
  check(saved.modifiedCount === 1);
}
