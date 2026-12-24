import { check, digest } from './commercial.js';
import { projectTerms } from './live-project.js';
import { invoiceEvidence, liveApi, liveConfigured, liveReport } from './stripe-live.js';
import { paymentPlan } from './stripe-reconciliation.js';

export const stages = { deposit: 'Implementation deposit', balance: 'Final balance', monthly: 'Monthly service' };
const serviceProduct = 'prod_Vq2AsgjeBcTFWQ';
const cataloguePrice = 'price_1UoM68CLXFtDKPdP9qLAXp4e';

export function billable(row, person) {
  const terms = projectTerms(row);

  if (!terms || terms.method === 'BACS' || !row._id.startsWith('booking:') || row.salesHold || row.sales.optedOut || row.project?.end ||
      (row.project && digest(row.project.terms) !== row.project.hash) ||
      row.quote.signature?.source !== 'manual' || terms.signing !== 'manual' || terms.invoiceDays !== 14 ||
      row.quote.id !== digest(['implementation', row._id]) || !person || person._id !== row.contactId ||
      typeof person.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(person.email)) {
    return null;
  }

  return digest([row._id, row.quote.signature.hash, person.email, row.project?.revision, row.salesVersion]);
}

function eligible(row, stage, rows) {
  const settled = (kind) => rows.some((entry) => entry.agreement === digest(row.quote.id) &&
    entry.stage === kind && entry.state === 'Matched');

  if (stage === 'deposit') {
    return !row.project;
  }

  if (!row.project?.finalAccepted || !settled('deposit')) {
    return false;
  }

  return stage === 'balance' ? !row.project.handover : settled('balance');
}

async function validateSubscription(api, customer, id, plan) {
  check(/^sub_[A-Za-z0-9]+$/.test(id));
  const sub = await api('subscriptions/' + id);
  const price = sub.items?.data?.[0]?.price;
  check(sub.id === id && sub.customer === customer && sub.status === 'active' && !sub.cancel_at_period_end &&
    !sub.cancel_at && !sub.pause_collection && sub.collection_method === 'charge_automatically' &&
    sub.created * 1000 >= plan.signedAt - 999 && sub.items.has_more === false && sub.items.data.length === 1 &&
    sub.items.data[0].quantity === 1 && price?.currency === 'gbp' && price.unit_amount === plan.amountPence &&
    price.recurring?.interval === 'month' && price.recurring.interval_count === 1 && price.recurring.usage_type === 'licensed');
  return sub;
}

async function validatePrice(api, plan, priceId) {
  check(/^price_[A-Za-z0-9]+$/.test(priceId));
  const price = await api('prices/' + priceId);
  check(price.id === priceId && price.active && price.currency === 'gbp' && price.unit_amount === plan.amountPence &&
    price.billing_scheme === 'per_unit' && !price.transform_quantity && price.recurring?.interval === 'month' &&
    price.recurring.interval_count === 1 && price.recurring.usage_type === 'licensed');
}

async function createCheckout(api, customer, plan, priceId) {
  const custom = priceId === 'signed';
  const line = custom ? {
    'line_items[0][price_data][product]': serviceProduct,
    'line_items[0][price_data][currency]': 'gbp',
    'line_items[0][price_data][unit_amount]': String(plan.amountPence),
    'line_items[0][price_data][recurring][interval]': 'month',
    'expand[0]': 'line_items',
  } : { 'line_items[0][price]': priceId };

  const session = await api('checkout/sessions', {
    mode: 'subscription', customer, client_reference_id: plan.reference,
    ...line, 'line_items[0][quantity]': '1',
    'subscription_data[metadata][crm_reference]': plan.reference,
    'payment_method_types[0]': 'card', 'adaptive_pricing[enabled]': 'false',
    success_url: 'https://www.william-purnell.com/portal',
  }, plan.reference + '-checkout');
  check(/^cs_live_[A-Za-z0-9]+$/.test(session.id) && session.customer === customer &&
    session.client_reference_id === plan.reference && session.mode === 'subscription' &&
    session.currency === 'gbp' && session.amount_total === plan.amountPence && session.status === 'open');

  if (custom) {
    const item = session.line_items?.data?.[0];
    const price = item?.price;
    check(session.line_items?.has_more === false && session.line_items.data.length === 1 &&
      item?.quantity === 1 && price?.product === serviceProduct && /^price_[A-Za-z0-9]+$/.test(price.id) &&
      price.currency === 'gbp' && price.unit_amount === plan.amountPence && price.billing_scheme === 'per_unit' &&
      !price.transform_quantity && price.recurring?.interval === 'month' &&
      price.recurring.interval_count === 1 && price.recurring.usage_type === 'licensed');
    return { checkout: session.id, price: price.id };
  }

  return { checkout: session.id, price: priceId };
}

export async function completeCheckout(db, pending, api) {
  const { plan, source, checkout, price } = pending;
  const records = db.collection('preferences');
  const session = await api('checkout/sessions/' + checkout);
  check(session.id === checkout && session.mode === 'subscription' && session.status === 'complete' &&
    session.payment_status === 'paid' && session.client_reference_id === plan.reference &&
    session.amount_total === plan.amountPence && session.currency === 'gbp' &&
    digest(session.customer) === plan.customerHash && /^in_[A-Za-z0-9]+$/.test(session.invoice));

  const provider = session.subscription;
  const providerHash = digest(provider);
  const sub = await validateSubscription(api, session.customer, provider, plan);
  check(sub.metadata?.crm_reference === plan.reference && sub.items.data[0].price.id === price);

  const invoice = await api('invoices/' + session.invoice);
  check(invoice.id === session.invoice && invoice.billing_reason === 'subscription_create');
  const evidence = await invoiceEvidence(invoice, 'invoice.paid', { ...plan, providerHash }, api);
  check(evidence.paidInFull);

  await db.client.withSession((clientSession) => clientSession.withTransaction(async () => {
    const options = { session: clientSession };
    const existing = await records.findOne({ _id: plan._id }, options);

    if (existing) {
      check(existing.providerHash === providerHash);
      return;
    }

    await records.insertOne({ _id: 'live-provider:' + providerHash, reference: plan.reference }, options);
    await records.insertOne({ ...plan, providerHash, provider, source }, options);
    await records.insertOne({ _id: 'live-receipt:' + digest(['checkout', checkout]), ...evidence }, options);
    await db.collection('audit').insertOne({
      actor: 'stripe', action: 'billing-checkout-paid', reference: source, hash: plan.quoteHash, providerHash, at: new Date(),
    }, options);
  }));
}

async function draft(api, plan, customer) {
  const invoice = await api('invoices', {
    customer, currency: 'gbp', collection_method: 'send_invoice', days_until_due: '14',
    auto_advance: 'false', pending_invoice_items_behavior: 'exclude', 'metadata[crm_reference]': plan.reference,
  }, plan.reference + '-draft');
  check(/^in_[A-Za-z0-9]+$/.test(invoice.id) && invoice.status === 'draft' && invoice.customer === customer &&
    invoice.metadata?.crm_reference === plan.reference && invoice.auto_advance === false);

  const line = await api('invoiceitems', {
    invoice: invoice.id, customer, amount: plan.amountPence, currency: 'gbp', description: stages[plan.stage],
  }, plan.reference + '-line');
  check(line.invoice === invoice.id && line.amount === plan.amountPence && line.currency === 'gbp');

  const current = await api('invoices/' + invoice.id);
  check(current.id === invoice.id && current.status === 'draft' && current.customer === customer &&
    current.currency === 'gbp' && current.total === plan.amountPence && current.amount_due === plan.amountPence &&
    current.auto_advance === false && current.metadata?.crm_reference === plan.reference);
  return invoice.id;
}

export async function approveBilling(db, actor, id, form, env = process.env, transport = fetch) {
  const stage = form.get('stage');
  const customer = form.get('customer');
  const monthly = stage === 'monthly';
  const names = ['stage', 'customer', 'confirm', 'revision', ...(monthly ? ['subscription'] : [])];
  check(actor && liveConfigured(env) && Object.hasOwn(stages, stage) && form.get('confirm') === 'yes' &&
    form.size === names.length && names.every((key) => form.getAll(key).length === 1) &&
    /^cus_[A-Za-z0-9]+$/.test(customer) && (monthly || env.CRM_STRIPE_LIVE_INVOICES === 'true'));

  const row = await db.collection('opportunities').findOne({ _id: id });
  const person = row && await db.collection('contacts').findOne({ _id: row.contactId });
  const revision = billable(row, person);
  check(revision && revision === form.get('revision') && eligible(row, stage, (await liveReport(db)).rows));

  const plan = paymentPlan({ ...row.quote, customer }, stage);
  plan._id = 'live-binding:' + digest([plan.agreement, stage]);
  plan.recipient = digest(person.email);
  plan.reference = digest(['live-v1', plan.agreement, plan.quoteHash, plan.customerHash, stage]);

  const api = await liveApi(env, transport);
  const recipient = await api('customers/' + customer);
  check(recipient.id === customer && recipient.object === 'customer' && recipient.email === person.email &&
    recipient.name === row.quote.terms.customer && !recipient.deleted);

  const selection = form.get('subscription');
  const subscription = selection === 'signed' && plan.amountPence === 35000 ? cataloguePrice : selection;
  const checkout = monthly && (selection === 'signed' || subscription.startsWith('price_'));

  if (checkout) {
    check(env.CRM_STRIPE_LIVE_CHECKOUT === 'true' && !row.project.handover);

    if (subscription !== 'signed') {
      await validatePrice(api, plan, subscription);
    }
  } else if (monthly) {
    check(row.project.handover);
    await validateSubscription(api, customer, subscription, plan);
  }

  const records = db.collection('preferences');
  check(!await records.findOne({ _id: /^live-binding:/, agreement: plan.agreement, customerHash: { $ne: plan.customerHash } }));
  const approval = { _id: 'live-approval:' + digest([plan.agreement, stage]), revision,
    reference: plan.reference, subscriptionHash: monthly ? digest(subscription) : null };

  // Commit the exact authorisation before the first external write. Never
  // generate a fresh operation key to work around a failed or timed-out call.
  await db.client.withSession((session) => session.withTransaction(async () => {
    const fresh = await db.collection('opportunities').findOne({ _id: id }, { session });
    const contact = await db.collection('contacts').findOne({ _id: row.contactId }, { session });
    check(billable(fresh, contact) === revision && !await records.findOne({ _id: plan._id }, { session }));

    const result = await records.updateOne(approval, {
      $setOnInsert: { actor, at: Date.now() },
    }, { upsert: true, session });

    if (result.upsertedCount) {
      await db.collection('audit').insertOne({
        actor, action: 'billing-approve-' + stage, reference: id, hash: plan.quoteHash,
        amountPence: plan.amountPence, customerHash: plan.customerHash, at: new Date(),
      }, { session });
    }
  }));

  const saved = await records.findOne(approval);
  check(saved && Date.now() - saved.at < 23 * 3600000);

  if (checkout) {
    const { checkout: checkoutId, price } = await createCheckout(api, customer, plan, subscription);
    await records.updateOne({ _id: 'live-checkout:' + digest(checkoutId) }, {
      $setOnInsert: { checkout: checkoutId, plan, source: id, price },
    }, { upsert: true });
    return;
  }

  const provider = monthly ? subscription : await draft(api, plan, customer);
  const providerHash = digest(provider);

  await db.client.withSession((session) => session.withTransaction(async () => {
    await records.insertOne({ _id: 'live-provider:' + providerHash, reference: plan.reference }, { session });
    await records.insertOne({ ...plan, providerHash, provider, source: id }, { session });
    await db.collection('audit').insertOne({
      actor, action: 'billing-linked-' + stage, reference: id, hash: plan.quoteHash, providerHash, at: new Date(),
    }, { session });
  }));
}

export async function billingView(db, row, person, env = process.env, transport = fetch) {
  const revision = billable(row, person);

  if (!revision || !liveConfigured(env)) {
    return null;
  }

  const agreement = digest(row.quote.id);
  const bindings = await db.collection('preferences').find({ _id: /^live-binding:/, agreement }).toArray();
  const { rows } = await liveReport(db);
  const next = Object.keys(stages).find((stage) => (stage === 'monthly' || env.CRM_STRIPE_LIVE_INVOICES === 'true') &&
    !bindings.some((entry) => entry.stage === stage) && eligible(row, stage, rows));

  const checkoutEnabled = env.CRM_STRIPE_LIVE_CHECKOUT === 'true';
  const pending = next === 'monthly' && await db.collection('preferences').findOne({ _id: /^live-checkout:/, source: row._id });
  let link;

  if (pending && checkoutEnabled && pending.plan.recipient === digest(person.email) && pending.plan.quoteHash === row.quote.signature.hash) {
    const read = await liveApi(env, transport);
    const session = await read('checkout/sessions/' + pending.checkout);

    if (session.status === 'open' && session.id === pending.checkout && session.mode === 'subscription' &&
        session.client_reference_id === pending.plan.reference && digest(session.customer) === pending.plan.customerHash &&
        session.currency === 'gbp' && session.amount_total === pending.plan.amountPence &&
        session.expires_at * 1000 > Date.now() && session.url?.startsWith('https://checkout.stripe.com/')) {
      link = session.url;
    }
  }

  const blocked = pending || (next === 'monthly' && !checkoutEnabled && !row.project.handover);
  return { revision, bindings, next: blocked ? null : next, checkoutEnabled, pending: Boolean(pending), link,
    rows: rows.filter((entry) => entry.agreement === agreement) };
}
