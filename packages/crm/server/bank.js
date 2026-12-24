import { check, digest, pennies } from './commercial.js';
import { validId } from './portal-access.js';

export function ukToday() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London' }).format(new Date());
}

function date(value) {
  check(/^20\d\d-\d\d-\d\d$/.test(value) && new Date(value).toISOString().slice(0, 10) === value);
  return value;
}

export function received(invoice) {
  return invoice.receipts.reduce((sum, item) => sum + item.amount, 0);
}

export function balances(invoices) {
  return invoices.reduce((total, invoice) => {
    const paid = received(invoice);
    total.paid += paid;
    total.due += invoice.amount - paid;
    return total;
  }, { paid: 0, due: 0 });
}

export function bankInvoices(db, contactId) {
  return db.collection('preferences').find({
    _id: /^bank:/, ...(contactId ? { contactId } : {}),
  }).sort({ issued: -1, number: -1 }).toArray();
}

export async function writeBank(db, actor, form, session) {
  const action = form.get('action');
  const contactId = form.get('contact');
  const number = form.get('number')?.trim().toUpperCase();
  const key = 'bank:' + digest(number || '');
  const records = db.collection('preferences');

  check(actor && session && validId(contactId));
  check([...form.keys()].every((name) => form.getAll(name).length === 1));
  check(await db.collection('opportunities').findOne({ contactId, outcome: 'client' }, { session }));

  if (action === 'preference') {
    const method = form.get('method');
    check(['BACS', 'Stripe', 'Ask'].includes(method));
    await records.updateOne({ _id: 'pay-method:' + contactId }, { $set: { method } }, { upsert: true, session });
    await db.collection('audit').insertOne({ actor, action: 'payment-preference', reference: contactId, method, at: new Date() }, { session });
    return;
  }

  check(number && /^[A-Z0-9][A-Z0-9._/-]{0,59}$/.test(number));
  const existing = await records.findOne({ _id: key }, { session });
  const invoice = action === 'invoice';
  const today = ukToday();
  const amount = pennies(form.get('amount'));
  check(amount > 0);

  if (invoice) {
    const description = form.get('description')?.trim();
    const issued = date(form.get('issued'));
    const due = date(form.get('due'));

    check(!existing && description && description.length <= 140 && !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(description));
    check(issued <= today && due >= issued && !form.has('paid'));
    await records.insertOne({ _id: key, contactId, number, issued, due, description, amount, receipts: [] }, { session });
  } else {
    check(action === 'receipt' && existing?.contactId === contactId && form.get('checked') === 'yes');
    const paid = date(form.get('paid'));

    check(paid >= existing.issued && paid <= today && amount <= existing.amount - received(existing));
    check(form.get('version') === String(existing.receipts.length));
    await records.updateOne({ _id: key }, { $push: { receipts: { paid, amount } } }, { session });
  }

  await db.collection('audit').insertOne({
    actor, action: 'bank-' + action, reference: key, amount, at: new Date(),
  }, { session });
}

export async function recordBank(db, actor, form) {
  return db.client.withSession((session) => session.withTransaction(() => writeBank(db, actor, form, session)));
}
