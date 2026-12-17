import { approve, check, digest, invoice, revise, sign } from './commercial.js';
import { sandboxReport } from './stripe-reconciliation.js';
import { sandboxStripe } from './stripe.js';

const key = 'sandbox-exercise:v1';
const retryWindow = 23 * 3600000;

function example(now) {
  const deal = {
    id: 'crm-sandbox-exercise-v1', offer: 'detail', contact: 'fictional', versions: [], invoices: [],
  };
  revise(deal, {
    setup: '2750', monthly: '350', hourly: '50', daily: '350', scope: 'Synthetic payment check',
    acceptance: 'Fictional demo', inputs: 'None', exclusions: 'All real work', response: 'Test only', tax: 'Test only',
  }, now);
  approve(deal, now);
  sign(deal, deal.approval.hash, deal.contact, now);

  return deal;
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
