import { destination, pinInvoice, requireInvoices } from './bank-security.js';
import { check, day, digest } from './commercial.js';
import { bankInvoices, received, ukToday } from './bank.js';
import { projectTerms } from './live-project.js';

const labels = { deposit: 'Implementation deposit', balance: 'Implementation balance', monthly: 'Monthly service' };

function anniversary(anchor, offset) {
  const [year, month, date] = anchor.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + offset, 0)).getUTCDate();

  return new Date(Date.UTC(year, month - 1 + offset, Math.min(date, last))).toISOString().slice(0, 10);
}

export function nextBankDraft(row, invoices, today = ukToday()) {
  const terms = projectTerms(row);
  const project = row.project;

  if (terms?.method !== 'BACS' || row.salesHold || row.sales?.optedOut || project?.revocation ||
      row.quote.signature?.source !== 'manual' || row.quote.signature.hash !== digest(terms) ||
      terms.agreement !== row.quote.id || row.quote.id !== digest(['implementation', row._id]) ||
      terms.invoiceDays !== 14 || (project && digest(project.terms) !== project.hash)) {
    return null;
  }

  const agreement = digest(terms.agreement);
  const quoteHash = row.quote.signature.hash;
  const linked = invoices.filter((item) => item.agreement === agreement);
  const existing = (stage) => linked.find((item) => item.stage === stage);
  const settled = (stage) => {
    const item = existing(stage);
    return item && item.quoteHash === quoteHash && item.amount === terms[stage] && received(item) === item.amount;
  };
  const draft = (stage, supply) => ({
    source: row._id, agreement, quoteHash, stage, supply, amount: terms[stage], customer: terms.customer,
    contactId: row.contactId, description: (terms.projectName || (terms.offer === 'detail'
      ? 'Technical Document Search' : 'Workflow automation')) + ' - ' + labels[stage],
    key: digest([agreement, quoteHash, stage, supply]),
  });

  if (!existing('deposit')) {
    return project ? null : draft('deposit', row.quote.signature.signedOn);
  }

  if (!settled('deposit') || !project?.finalAccepted) {
    return null;
  }

  if (!existing('balance')) {
    return project.handover ? null : draft('balance', ukToday(project.finalAccepted.at));
  }

  if (!settled('balance') || !project.handover) {
    return null;
  }

  const anchor = ukToday(project.handover.at);
  const end = project.end && ukToday(project.end);
  const billed = new Set(linked.filter((item) => item.stage === 'monthly').map((item) => item.supply));

  for (let index = 0; index <= billed.size; index++) {
    const supply = anniversary(anchor, index);

    if (supply > today || (end && supply >= end)) {
      return null;
    }

    if (!billed.has(supply)) {
      return draft('monthly', supply);
    }
  }

  return null;
}

export async function draftQueue(db, invoices, today = ukToday()) {
  const rows = await db.collection('opportunities').find({
    outcome: 'client', 'quote.terms.method': 'BACS', 'quote.signature.hash': { $exists: true },
  }, { projection: {
    status: 1, outcome: 1, salesHold: 1, review: 1, contactId: 1, 'sales.stage': 1, 'sales.optedOut': 1,
    quote: 1, 'project.terms': 1, 'project.hash': 1, 'project.finalAccepted.at': 1, 'project.handover.at': 1,
    'project.end': 1, 'project.revocation': 1,
  } }).toArray();

  return rows.map((row) => nextBankDraft(row, invoices, today)).filter(Boolean);
}

export async function billingDue(db, today) {
  const invoices = await bankInvoices(db);

  return invoices.some((item) => item.due < today && received(item) < item.amount) ||
    (await draftQueue(db, invoices, today)).length > 0;
}

export async function issueBank(db, actor, source, form) {
  check(actor && form.size === 4 && form.get('action') === 'issue-bank' && form.get('confirmed') === 'yes');
  const address = form.get('address')?.trim().replaceAll('\r\n', '\n');
  check(address && address.length <= 320 && !/[\x00-\x09\x0b-\x1f\u202a-\u202e\u2066-\u2069]/.test(address));

  return db.client.withSession((session) => session.withTransaction(async () => {
    const records = db.collection('preferences');
    const projects = db.collection('opportunities');
    const row = await projects.findOne({ _id: source }, { session });
    const invoices = await records.find({ _id: /^bank:/, source }, { session }).toArray();
    await requireInvoices(db, invoices, session);
    const issued = ukToday();
    const draft = nextBankDraft(row, invoices, issued);

    check(draft && draft.key === form.get('key') && draft.supply <= issued && draft.amount > 0);
    check(!await records.findOne({ _id: /^live-binding:/, agreement: draft.agreement }, { session }));
    const payee = await destination(db, session);
    check(payee?.fingerprint);

    const counter = await records.findOneAndUpdate({ _id: 'bacs-sequence' },
      { $inc: { value: 1 } }, { session, upsert: true, returnDocument: 'after' });
    const number = 'WPB-' + String(counter.value).padStart(7, '0');
    const due = new Date(Date.parse(issued) + 14 * day).toISOString().slice(0, 10);
    const invoice = {
      ...draft, _id: 'bank:' + digest(number), number, address, payee: payee.fingerprint,
      supplier: row.quote.terms.supplier, tax: row.quote.terms.tax, issued, due, receipts: [],
    };

    await projects.updateOne({ _id: source }, { $inc: { bankRevision: 1 } }, { session });
    await pinInvoice(db, invoice, session);
    await records.insertOne(invoice, { session });
    await db.collection('audit').insertOne({
      actor, action: 'issue-bacs', reference: invoice._id, source, amount: invoice.amount, at: new Date(),
    }, { session });
    return invoice._id.slice(5);
  }));
}
