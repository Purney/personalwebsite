import { applyPlan, fields as planFields, readPlans } from './maintenance.js';
import { companyName, registeredOffice, registration } from '../../../lib/company.js';
import { check, digest, pennies, revise, approve, sign } from './commercial.js';
import { liveBrief, validSource } from './live-research.js';
import { priceGuide, pricingVersion } from './offers.js';
import { initialiseSales } from './tasks.js';

export function canAddProject(row) {
  return Boolean((row?.status === 'confirmed' || row?.manual === 'client') && row.contactId && !row.review && !row.salesHold &&
    !row.sales?.optedOut && row.outcome !== 'unsuccessful' &&
    (row.manual === 'client' || row.sales?.attendance === 'attended' || row.quote?.signature || row.parentSource));
}

export async function addProject(db, actor, source, form) {
  const name = form.get('name')?.trim();
  const selected = form.get('kind');
  const custom = /^template:([a-f0-9]{64}):(\d+)$/.exec(selected);
  check(actor && validSource(source) && exact(form, ['name', 'kind', 'revision', 'action']) &&
    form.get('action') === 'new-project' && (custom || ['detail', 'general'].includes(selected)) &&
    name && name.length <= 100 && !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/u.test(name));

  return db.client.withSession((session) => session.withTransaction(async () => {
    const template = custom && await db.collection('preferences').findOne({
      _id: 'template:' + custom[1], version: Number(custom[2]),
    }, { session });
    check(!custom || template);
    const kind = template ? template.kind : selected;
    const records = db.collection('opportunities');
    const original = await records.findOne({ _id: source }, { session });
    check(canAddProject(original) && quoteContext(original).revision === form.get('revision'));
    const parentSource = original.parentSource || source;
    const now = new Date();
    // Keep the implementation route namespace, without creating a calendar event or attendance.
    const id = 'booking:' + digest(['additional-project', parentSource, name.toLowerCase()]).slice(0, 32);
    const row = {
      ...(template ? { quoteTemplate: template } : {}),
      _id: id, parentSource, projectName: name, contactId: original.contactId, kind,
      status: 'confirmed', order: 1, start: null, createdAt: now, updatedAt: now,
    };
    const sales = initialiseSales(row, +now);
    row.sales = { ...sales, stage: 'qualified', attendance: 'none', tasks: [],
      history: [{ at: +now, label: 'Additional project requested' }] };
    const guide = priceGuide(kind, null, null);
    row.research = { revision: 1, decision: {
      offer: kind, reason: name, suggested: kind, at: +now, version: liveBrief({ ...row, research: { revision: 1 } }).version,
      pricing: { version: guide.version, fee: guide.suggested, monthly: guide.monthly },
    } };
    await records.insertOne(row, { session });
    await db.collection('audit').insertOne({ actor, action: 'new-project', reference: id, source, at: now }, { session });
    return id;
  }));
}

export const descriptions = {
  customer: 'Contracting business or individual',
  outcome: 'Outcome for the client',
  target: 'Target completion and dependencies',
  scope: 'Deliverables and boundaries',
  inputs: 'Client inputs and access needed',
  exclusions: 'Excluded work',
  acceptance: 'How the client will confirm acceptance',
  response: 'Agreed support response target and working hours',
};

export const amounts = {
  setup: 'Implementation', monthly: 'Monthly service', hourly: 'Extra work per hour', daily: 'Extra work per day',
};

export function quoteContext(row) {
  const { choice, version } = liveBrief(row);
  const deal = row.quote;
  const latest = deal?.versions.at(-1);
  const binding = digest([row._id, row.contactId, version, row.salesVersion, row.recordingVersion, pricingVersion]);
  const revision = digest([binding, latest?.hash, deal?.approval?.hash]);
  let reason = '';

  if (row.status !== 'confirmed' || row.review || row.salesHold || row.sales?.optedOut ||
      (!row.parentSource && row.sales?.attendance !== 'attended') ||
      !['attended', 'qualified', 'proposed'].includes(row.sales.stage) ||
      ['client', 'unsuccessful'].includes(row.outcome) || deal?.signature || row.project) {
    reason = 'Quotes require an open, verified booking with attendance confirmed.';
  } else if (!choice || choice.pricing?.version !== pricingVersion || !['detail', 'general'].includes(choice.offer)) {
    reason = 'Record a current implementation offer decision in the brief. Audit pricing stays separate.';
  }

  return { reason, choice, latest, revision, binding };
}

function exact(form, names) {
  return form.size === names.length && names.every((name) => form.getAll(name).length === 1);
}

export const customSlots = ['custom1', 'custom2', 'custom3'];

function monthlyServices(form) {
  const services = [];
  const add = (id, name) => {
    const minutes = form.get(id + 'Minutes');
    check(/^[1-9]\d{0,4}$/.test(minutes) && Number(minutes) <= 44640);
    check(!services.some((item) => item.name.toLowerCase() === name.toLowerCase()));
    services.push({ id, name, minutes: Number(minutes) });
  };

  if (form.has('issue')) {
    check(form.get('issue') === 'yes');
    add('issue', 'Issue-sheet processing');
  }

  for (const id of customSlots) {
    const name = form.get(id).trim();

    if (name || form.get(id + 'Minutes')) {
      check(name && name.length <= 80 && !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/u.test(name));
      check(!/^issue[\s-]*sheets?(?: processing)?$/i.test(name));
      add(id, name);
    }
  }

  return services;
}

function extractPlans(form) {
  if (!form.has('plan.name')) {
    return null;
  }

  const plans = readPlans(form, 35000);

  for (const field of planFields) {
    form.delete('plan.' + field);
  }

  check(!form.has('monthly') && !form.has('response'));
  form.set('monthly', (plans[0].fee / 100).toFixed(2));
  form.set('response', plans[0].response);
  return plans;
}

function validated(input) {
  const form = new URLSearchParams(input);
  const plans = extractPlans(form);
  const names = [...Object.keys(descriptions), ...Object.keys(amounts)];
  const options = ['issueMinutes', ...customSlots.flatMap((id) => [id, id + 'Minutes'])];

  if (form.has('issue')) {
    options.push('issue');
  }

  const method = form.has('method') ? form.get('method') : 'Stripe';
  check(['Stripe', 'BACS'].includes(method));

  if (form.has('method')) {
    options.push('method');
  }

  check(exact(form, ['revision', 'action', 'reviewed', ...names, ...options]) && form.get('reviewed') === 'yes');
  const fields = {};

  for (const name of names) {
    const value = form.get(name).trim().replaceAll('\r\n', '\n');
    check(value && value.length <= (name === 'customer' ? 160 : 1200) &&
      !/[\x00-\x09\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(value));

    if (Object.hasOwn(amounts, name)) {
      check(/^\d{1,7}(\.\d{1,2})?$/.test(value));
    }

    fields[name] = value;
  }

  return { ...fields, method, plans, services: monthlyServices(form), tax: 'No VAT charged. Supplier is not VAT registered.' };
}

export async function saveTemplate(db, actor, input) {
  const form = new URLSearchParams(input);
  const plans = extractPlans(form);
  const name = form.get('name')?.trim();
  const kind = form.get('kind');
  const version = Number(form.get('version'));
  check(actor && name && name.length <= 80 && !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(name));
  check(['detail', 'general'].includes(kind) && Number.isSafeInteger(version) && version >= 0);
  const key = 'template:' + digest(name.toLowerCase());
  const fields = {};
  const allowed = new Set(['name', 'kind', 'version', 'issue', 'issueMinutes', ...customSlots,
    ...customSlots.map((id) => id + 'Minutes'), ...Object.keys(descriptions), ...Object.keys(amounts)]);
  check(['name', 'kind', 'version'].every((id) => form.has(id)));
  check([...form.keys()].every((id) => allowed.has(id) && id !== 'customer' && form.getAll(id).length === 1));

  for (const field of Object.keys(descriptions)) {
    const text = form.get(field)?.trim().replaceAll('\r\n', '\n');

    if (text) {
      check(text.length <= 1200 && !/[\x00-\x09\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(text));
      fields[field] = text;
    }
  }

  const guide = priceGuide(kind, null, null);

  for (const field of Object.keys(amounts)) {
    if (form.get(field)) {
      fields[field] = pennies(form.get(field));
      check(fields[field] >= ({ setup: guide.minimum, monthly: guide.monthly }[field] || 1));
    }
  }

  check(fields.scope);
  fields.services = monthlyServices(form);
  if (plans) {
    fields.plans = plans;
  }

  const template = { name, kind, fields, version: version + 1 };

  return db.client.withSession((session) => session.withTransaction(async () => {
    const records = db.collection('preferences');

    if (version) {
      const saved = await records.updateOne({ _id: key, version, name }, { $set: template }, { session });
      check(saved.matchedCount === 1);
    } else {
      await records.insertOne({ _id: key, ...template }, { session });
    }

    await db.collection('audit').insertOne({
      actor, action: 'save-template', reference: key, version: template.version, at: new Date(),
    }, { session });
  }));
}

export async function saveQuote(db, actor, id, form) {
  check(actor && validSource(id) && id.startsWith('booking:'));

  return db.client.withSession((session) => session.withTransaction(async () => {
    const collection = db.collection('opportunities');
    const row = await collection.findOne({ _id: id }, { session });
    check(row);

    const { reason, choice, latest, revision, binding } = quoteContext(row);
    const action = form.get('action');
    check(!reason && form.get('revision') === revision);

    const now = Date.now();
    const deal = row.quote || { id: digest(['implementation', id]), contact: row.contactId, versions: [] };
    check(deal.contact === row.contactId && !deal.signature);

    if (action === 'revise') {
      const fields = validated(form);
      deal.offer = choice.offer;
      revise(deal, fields, now);

      const next = deal.versions.at(-1);
      Object.assign(next.terms, {
        supplier: { companyName, registration, registeredOffice },
        supplierSignatory: 'William Purnell',
        clientSignatureBlock: true,
        ...(row.parentSource ? { projectName: row.projectName } : {}),
        binding, customer: fields.customer, invoiceDays: 14, preparedAt: now, signing: 'manual',
        outcome: fields.outcome, target: fields.target,
        ownership: 'William Purnell Ltd retains the software and its source code. The client retains ownership of its data.',
        method: fields.method, paymentVersion: 2,
        payment: 'Once both parties have signed, we’ll invoice you for 50% of the implementation fee. Work starts after we receive the deposit. We’ll invoice the remaining 50% when you approve the final build. Payment is due within 14 days of each invoice date. We’ll hand over the completed system after we receive the balance.',
        serviceStart: fields.method === 'BACS'
          ? 'Pay all invoices by bank transfer using the invoice number as your reference. The required monthly service starts at handover. We’ll invoice the agreed fee at handover and monthly thereafter. Each invoice is due within 14 days.'
          : 'The monthly service is required and starts at handover. Before handover, you’ll authorise recurring payments through Stripe. We’ll collect the monthly fee shown in your quote automatically, starting on the handover date and then each month.',
        services: fields.services,
        support: 'Your monthly fee covers hosting, security updates and fixes needed to keep the system working as agreed. Your quote lists any additional services included in your monthly fee, such as routine issue-sheet processing, along with the allowance for each service. Unused time expires at the end of each billing month.',
        overage: 'We’ll quote separately for work beyond those allowances, new features or changes to the agreed scope. We’ll wait for your approval before starting that work.',
        cancellation: 'You can end the monthly service for an individual project by giving one calendar month’s written notice. Please name the project in your notice. Your other projects will continue under their own agreements. For 60 days after that service ends, you can still view and download documents shared with you for that project.',
      });
      if (fields.plans) {
        const terms = next.terms;
        terms.plans = fields.plans;
        terms.extras = fields.services;
        terms.support = 'Hosting, maintenance, security updates and system monitoring are included. Corrections required to deliver the agreed build remain covered separately. Monthly allowances expire at the end of each billing month. Any agreed plan change takes effect at the next agreed billing cycle.';

        if (fields.plans.length === 1) {
          applyPlan(terms, fields.plans[0]);
        } else {
          delete terms.monthly;
          delete terms.response;
        }
      }

      next.hash = digest(next.terms);
    } else if (action === 'choose-plan') {
      check(exact(form, ['revision', 'action', 'hash', 'selection']) && latest?.terms.binding === binding &&
        latest.hash === deal.approval?.hash && latest.hash === form.get('hash') && latest.hash === digest(latest.terms) &&
        latest.terms.expires > now && !latest.terms.plan && latest.terms.plans?.length > 1);
      const index = form.get('selection');
      check(/^(0|[1-9]\d?)$/.test(index) && latest.terms.plans[Number(index)]);
      const terms = structuredClone(latest.terms);
      terms.version++;
      terms.comparison = latest.hash;
      applyPlan(terms, terms.plans[Number(index)]);
      deal.versions.push({ terms, hash: digest(terms) });
      deal.approval = null;
    } else if (action === 'record-signature') {
      check(exact(form, ['revision', 'action', 'hash', 'signer', 'signedOn', 'reference', 'verified']) &&
        form.get('verified') === 'yes' && latest?.terms.binding === binding &&
        latest.hash === deal.approval?.hash && form.get('hash') === latest.hash);

      const signer = form.get('signer').trim();
      const signedOn = form.get('signedOn');
      const reference = form.get('reference').trim();
      const date = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit',
      });

      check(signer && signer.length <= 120 && !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/u.test(signer) &&
        /^[a-zA-Z0-9][a-zA-Z0-9 _.-]{0,79}$/.test(reference));
      check(/^\d{4}-\d\d-\d\d$/.test(signedOn) && Number.isFinite(Date.parse(signedOn)) &&
        new Date(signedOn).toISOString().startsWith(signedOn) &&
        signedOn >= date.format(deal.approval.at) && signedOn <= date.format(now));

      check(!latest.terms.plans || latest.terms.plan);
      sign(deal, latest.hash, row.contactId, now);
      Object.assign(deal.signature, { source: 'manual', name: signer, signedOn, reference });
    } else {
      check(action === 'approve' && latest?.terms.binding === binding && latest.terms.offer === choice.offer &&
        exact(form, ['revision', 'action', 'hash']) && form.get('hash') === latest.hash);
      approve(deal, now);
    }

    const current = deal.versions.at(-1);
    const result = await collection.updateOne({ _id: id }, { $set: { quote: deal } }, { session });
    check(result.modifiedCount === 1);
    await db.collection('audit').insertOne({
      actor, action: 'quote-' + action, reference: id, hash: current.hash, version: current.terms.version, at: new Date(now),
    }, { session });
  }, { timeoutMS: 10000 }));
}
