import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { check } from './commercial.js';

const id = 'bacs-payee';
const lock = 'security:bacs:v1';

function encryptionKey() {
  const value = process.env.CRM_BACS_KEY?.trim();
  check(/^[a-f0-9]{64}$/.test(value));
  return Buffer.from(value, 'hex');
}

function fingerprint(record) {
  const key = createHmac('sha256', encryptionKey()).update('bacs-pin-v1').digest();
  return createHmac('sha256', key).update(JSON.stringify(record)).digest('hex');
}

function context(db, ending) {
  return Buffer.from(JSON.stringify([db.databaseName, lock, ending]));
}

export async function saveDestination(db, actor, details, session) {
  const ending = details.account.slice(-4);
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), nonce);
  cipher.setAAD(context(db, ending));
  const body = Buffer.concat([cipher.update(JSON.stringify(details)), cipher.final()]);
  const record = {
    _id: id, ending, nonce: nonce.toString('hex'), body: body.toString('hex'),
    tag: cipher.getAuthTag().toString('hex'),
  };

  // Production records credentials can insert and read activities, never edit or delete them.
  const at = new Date();
  await db.collection('activities').insertOne({ _id: lock, fingerprint: fingerprint(record), at }, { session });
  await db.collection('preferences').insertOne(record, { session });
  await db.collection('audit').insertOne({ _id: lock, actor, action: 'bacs-payee-setup', at }, { session });
}

export async function destination(db, session) {
  const pin = await db.collection('activities').findOne({ _id: lock }, { session });
  const record = await db.collection('preferences').findOne({ _id: id }, { session });

  if (!pin && !record) {
    return null;
  }

  if (!pin || !record || !/^([a-f0-9]{64})$/.test(process.env.CRM_BACS_KEY?.trim()) ||
      pin.fingerprint !== fingerprint(record) || !/^\d{4}$/.test(record.ending)) {
    return { blocked: true };
  }

  return { ending: record.ending, fingerprint: pin.fingerprint };
}

function invoiceFingerprint(invoice) {
  const fields = Object.keys(invoice).sort();
  return fingerprint(['invoice', fields.map((key) => [key, invoice[key]])]);
}

// Each receipt and each reversal advances the immutable history by one.
function revision(invoice, offset = 0) {
  const count = invoice.receipts.reduce((n, receipt) => n + (receipt.reversed ? 2 : 1), offset);
  return lock + ':' + invoice._id + ':' + count;
}

export async function verifiedInvoices(db, invoices, session) {
  const linked = invoices.filter((item) => item.source);
  const ids = linked.flatMap((item) => [revision(item), revision(item, 1)]);

  if (!ids.length) {
    return [];
  }

  const entries = await db.collection('activities').find({ _id: { $in: ids } }, { session }).toArray();
  const pins = new Map(entries.map((entry) => [entry._id, entry.fingerprint]));

  return linked.filter((item) => pins.get(revision(item)) === invoiceFingerprint(item) &&
    !pins.has(revision(item, 1)));
}

export async function requireInvoices(db, invoices, session) {
  check((await verifiedInvoices(db, invoices, session)).length === invoices.length);
}

export async function pinInvoice(db, invoice, session) {
  await db.collection('activities').insertOne({
    _id: revision(invoice), fingerprint: invoiceFingerprint(invoice),
  }, { session });
}

export async function revealDestination(db, invoice, actor) {
  const state = await destination(db);
  check(actor && state?.fingerprint && state.fingerprint === invoice.payee);
  await requireInvoices(db, [invoice]);
  const record = await db.collection('preferences').findOne({ _id: id });
  check(record && fingerprint(record) === state.fingerprint);

  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(record.nonce, 'hex'));
  decipher.setAAD(context(db, record.ending));
  decipher.setAuthTag(Buffer.from(record.tag, 'hex'));
  const details = JSON.parse(Buffer.concat([decipher.update(record.body, 'hex'), decipher.final()]).toString());
  check(details.account.slice(-4) === state.ending);

  const now = Date.now();
  const since = new Date(now - now % 600000);
  const recent = { $eq: ['$since', since] };
  await db.collection('preferences').updateOne({ _id: 'security:bacs:views' }, [{
    $set: { since, count: { $cond: [recent, { $add: ['$count', 1] }, 1] } },
  }], { upsert: true });

  await db.collection('audit').insertOne({
    actor, action: 'bacs-invoice-view', reference: invoice._id, at: new Date(),
  });
  return details;
}

export async function notifyDestination(db, send) {
  const state = await destination(db);

  if (!state) {
    return;
  }

  if (state.blocked) {
    return securityAlert(db, send, 'blocked', 'BACS invoicing blocked',
      'The saved payment destination failed its integrity check. Stop sharing invoices and investigate the CRM records.');
  }

  await securityAlert(db, send, 'configured', 'BACS destination saved',
    'A receiving account has been set up in the CRM. If you did not do this, stop sharing invoices and review access immediately.');

  const invoices = await db.collection('preferences').find({ _id: /^bank:/, source: { $exists: true } }).toArray();

  if ((await verifiedInvoices(db, invoices)).length !== invoices.length) {
    await securityAlert(db, send, 'history', 'BACS history needs review',
      'An issued invoice or payment record failed verification. Check the original invoices and bank statement before proceeding.');
  }

  const views = await db.collection('preferences').findOne({ _id: 'security:bacs:views' });

  if (views?.count >= 10 && views.since > new Date(Date.now() - 900000)) {
    await securityAlert(db, send, 'volume', 'Review CRM invoice access',
      'At least ten full invoices were opened in a short period. If this was unexpected, review owner access immediately.');
  }
}

async function securityAlert(db, send, key, subject, message) {
  const alerts = db.collection('preferences');
  const now = new Date();
  const filter = { _id: 'security:bacs:alert:' + key };

  await alerts.updateOne(filter, { $setOnInsert: { next: now } }, { upsert: true });

  const claim = await alerts.findOneAndUpdate(
    { ...filter, next: { $lte: now } },
    { $set: { next: new Date(now.getTime() + 3600000) } },
  );

  if (!claim) {
    return;
  }

  await send('hello@william-purnell.com', subject, message);

  if (key !== 'configured') {
    await alerts.updateOne(filter, { $set: { next: new Date(now.getTime() + 86400000) } });
  } else {
    await alerts.updateOne(filter, { $unset: { next: '' } });
  }
}
