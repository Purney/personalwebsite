import { saveDestination, pinInvoice, requireInvoices } from './bank-security.js';
import { check, digest, pennies } from './commercial.js';
import { validId } from './portal-access.js';

export function ukToday(value = Date.now()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London' }).format(new Date(value));
}

function date(value) {
  check(/^20\d\d-\d\d-\d\d$/.test(value) && new Date(value).toISOString().slice(0, 10) === value);
  return value;
}

export function received(invoice) {
  return invoice.receipts.reduce((sum, item) => sum + (item.reversed ? 0 : item.amount), 0);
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

export function bankEvidence(invoices) {
  return invoices.filter((invoice) => invoice.source && invoice.agreement && invoice.quoteHash).map((invoice) => {
    const paid = received(invoice);
    const last = invoice.receipts.filter((item) => !item.reversed).at(-1);

    return {
      method: 'BACS', agreement: invoice.agreement, quoteHash: invoice.quoteHash, stage: invoice.stage,
      amount: invoice.amount, paid, received: Date.parse(last?.paid || invoice.issued),
      state: paid === invoice.amount && paid > 0 ? 'Matched' : 'Pending',
    };
  });
}

export async function statementMatches(db, text) {
  const lines = text.trim().split(/\r?\n/);
  check(lines.length <= 201 && lines.shift()?.trim().toLowerCase() === 'date,reference,amount,transaction');
  const invoices = await bankInvoices(db);
  const matches = [];
  const seen = new Set();
  const repeated = new Set();

  for (const line of lines) {
    const [paid, number, value, id, ...extra] = line.split(',').map((item) => item.trim());
    check(!extra.length && /^[a-z0-9._/-]{1,100}$/i.test(id || '') && number.length <= 100);
    const transaction = digest(id.toUpperCase());
    const invoice = invoices.find((item) => item.number === number.toUpperCase());

    for (const key of [transaction, number.toUpperCase()]) {
      if (seen.has(key)) {
        repeated.add(key);
      }

      seen.add(key);
    }

    if (invoice && !invoice.receipts.length && date(paid) >= invoice.issued && paid <= ukToday() &&
        /^\d{1,7}(\.\d{1,2})?$/.test(value) && pennies(value) === invoice.amount) {
      matches.push({ invoice, paid, transaction });
    }
  }

  const used = await db.collection('preferences').find({
    _id: { $in: matches.map((item) => 'statement:' + item.transaction) },
  }).toArray();

  return matches.filter(({ invoice, transaction }) => !repeated.has(invoice.number) &&
    !repeated.has(transaction) && !used.some((item) => item._id === 'statement:' + transaction));
}

export async function writeBank(db, actor, form, session) {
  const action = form.get('action');
  const contactId = form.get('contact');
  const number = form.get('number')?.trim().toUpperCase();
  const key = 'bank:' + digest(number || '');
  const records = db.collection('preferences');

  check(actor && session);
  check([...form.keys()].every((name) => form.getAll(name).length === 1));
  if (action === 'payee') {
    const name = form.get('name')?.trim();
    const account = form.get('account');
    const sort = form.get('sort')?.replaceAll('-', '');
    check(name && name.length <= 80 && !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(name) &&
      /^\d{8}$/.test(account) && /^\d{6}$/.test(sort) && form.get('checked') === 'yes');
    await saveDestination(db, actor, { name, account, sort }, session);
    return;
  }

  check(validId(contactId));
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

  if (existing?.source) {
    await requireInvoices(db, [existing], session);
  }

  if (action === 'reverse') {
    const reason = form.get('reason')?.trim();
    const index = Number(form.get('index'));
    check(existing?.contactId === contactId && form.get('checked') === 'yes' && Number.isSafeInteger(index) &&
      index >= 0 && form.has('index') && existing.receipts[index] && !existing.receipts[index].reversed &&
      reason && reason.length <= 200 && !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(reason));

    if (existing.source) {
      await db.collection('opportunities').updateOne({ _id: existing.source }, { $inc: { bankRevision: 1 } }, { session });
    }

    const at = new Date();

    if (existing.source) {
      existing.receipts[index].reversed = at;
      await pinInvoice(db, existing, session);
    }

    await records.updateOne({ _id: key }, { $set: { ['receipts.' + index + '.reversed']: at } }, { session });
    await db.collection('audit').insertOne({ actor, action: 'reverse-bacs', reference: key, index, reason, at }, { session });
    return;
  }

  const amount = pennies(form.get('amount'));
  check(amount > 0);

  if (invoice) {
    const description = form.get('description')?.trim();
    const issued = date(form.get('issued'));
    const due = date(form.get('due'));

    check(!existing && !number.startsWith('WPB-') && description && description.length <= 140 && !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(description));
    check(issued <= today && due >= issued && !form.has('paid'));
    await records.insertOne({ _id: key, contactId, number, issued, due, description, amount, receipts: [] }, { session });
  } else {
    check(action === 'receipt' && existing?.contactId === contactId && form.get('checked') === 'yes');
    const paid = date(form.get('paid'));

    check(paid >= existing.issued && paid <= today && amount <= existing.amount - received(existing));
    check(form.get('version') === String(existing.receipts.length));
    const receipt = { paid, amount };

    if (form.has('transaction')) {
      const transaction = form.get('transaction');
      check(/^[a-f0-9]{64}$/.test(transaction) && amount === existing.amount && !existing.receipts.length);
      await records.insertOne({ _id: 'statement:' + transaction, invoice: key }, { session });
      receipt.transaction = transaction;
    }

    if (existing.source) {
      existing.receipts.push(receipt);
      await pinInvoice(db, existing, session);
    }

    await records.updateOne({ _id: key }, { $push: { receipts: receipt } }, { session });
  }

  await db.collection('audit').insertOne({
    actor, action: 'bank-' + action, reference: key, amount, at: new Date(),
  }, { session });
}

export async function confirmMatches(db, actor, form) {
  const matches = form.getAll('match');
  check(actor && form.get('checked') === 'yes' && matches.length && matches.length <= 200);

  return db.client.withSession((session) => session.withTransaction(async () => {
    for (const match of matches) {
      const [number, paid, amount, transaction, ...extra] = match.split('|');
      check(!extra.length && /^[a-f0-9]{64}$/.test(transaction));
      const invoice = await db.collection('preferences').findOne({ _id: 'bank:' + digest(number) }, { session });
      check(invoice && String(invoice.amount) === amount);

      await writeBank(db, actor, new URLSearchParams({
        contact: invoice.contactId, amount: (invoice.amount / 100).toFixed(2), number, paid,
        transaction, checked: 'yes', action: 'receipt', version: '0',
      }), session);
    }
  }));
}

export async function recordBank(db, actor, form) {
  return db.client.withSession((session) => session.withTransaction(() => writeBank(db, actor, form, session)));
}
