import { check, digest, revise, approve, sign } from './commercial.js';
import { liveBrief, validSource } from './live-research.js';
import { pricingVersion } from './offers.js';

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

  if (row.status !== 'confirmed' || row.review || row.salesHold || row.sales?.optedOut || row.sales?.attendance !== 'attended' ||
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

function validated(form) {
  const names = [...Object.keys(descriptions), ...Object.keys(amounts)];
  check(exact(form, ['revision', 'action', 'reviewed', ...names]) && form.get('reviewed') === 'yes');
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

  return { ...fields, tax: 'No VAT charged. Supplier is not VAT registered.' };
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
        binding, customer: fields.customer, invoiceDays: 14, preparedAt: now, signing: 'manual',
        outcome: fields.outcome, target: fields.target,
        ownership: 'William Purnell Ltd retains the software and its source code. The client retains ownership of its data.',
        payment: '50% deposit after signature. Remaining balance before handover.',
        serviceStart: 'Monthly at handover, collected automatically with client authorisation.',
        overage: 'Unused issue-sheet hours expire each month. Quote extra processing before work starts.',
      });
      next.hash = digest(next.terms);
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
