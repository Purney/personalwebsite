import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { priceGuide } from './offers.js';

export const day = 86400000;

export function digest(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function check(condition) {
  if (!condition) {
    throw new Error('Decision unavailable');
  }
}

export function pennies(text) {
  check(/^\d{1,7}(\.\d{1,2})?$/.test(text));
  return Math.round(Number(text) * 100);
}

export function revise(deal, fields, now) {
  check(!deal.signature && ['detail', 'general'].includes(deal.offer));
  const guide = priceGuide(deal.offer, null, null);
  const setup = pennies(fields.setup);
  const monthly = pennies(fields.monthly);
  const deposit = Math.floor(setup / 2);

  check(setup >= guide.minimum && monthly >= guide.monthly && fields.scope.trim() && fields.acceptance.trim());
  const terms = {
    agreement: deal.id, version: deal.versions.length + 1, pricing: guide.version,
    offer: deal.offer, scope: fields.scope, acceptance: fields.acceptance, prerequisites: fields.inputs,
    exclusions: fields.exclusions, setup, monthly, deposit, balance: setup - deposit,
    tax: fields.tax, support: 'Hosting, agreed fixes and 120 minutes of issue sheets each month. Extra work requires approval.',
    hourly: pennies(fields.hourly), daily: pennies(fields.daily), response: fields.response,
    noticeMonths: 1, expires: now + 14 * day, currency: 'gbp',
  };
  check(terms.hourly && terms.daily && terms.prerequisites && terms.exclusions && terms.tax && terms.response);
  deal.versions.push({ terms, hash: digest(terms) });
  deal.approval = null;
}

export function approve(deal, now) {
  const version = deal.versions.at(-1);
  check(!deal.signature && !deal.approval && version && version.terms.expires > now && version.hash === digest(version.terms));
  deal.approval = { hash: version.hash, at: now };
}

export function sign(deal, hash, verifiedContact, now) {
  const version = deal.versions.at(-1);
  check(!deal.signature && hash && hash === deal.approval?.hash && hash === version.hash &&
    digest(version.terms) === hash && verifiedContact === deal.contact && now >= deal.approval.at && now < version.terms.expires);
  deal.signature = { hash, signer: verifiedContact, at: now };
  deal.terms = structuredClone(version.terms);
}

export function invoice(deal, kind, id, now) {
  check(deal.signature && digest(deal.terms) === deal.signature.hash && !deal.hold &&
    ['deposit', 'balance'].includes(kind) && !deal.invoices.some((item) => item.kind === kind || item.id === id));
  check(kind === 'deposit' || (settled(deal, 'deposit') && deal.finalAccepted));
  deal.invoices.push({ id, kind, amount: deal.terms[kind], approvedAt: now,
    key: deal.signature.hash + '-' + kind, paid: 0, refunded: 0, status: 'open' });
}

export function settled(deal, kind) {
  return !deal.hold && deal.invoices.some((item) => item.kind === kind &&
    item.status === 'paid' && item.paid === item.amount && !item.refunded);
}

function signedEvent(raw, signature, secret, now, live) {
  check(Buffer.isBuffer(raw) && raw.length <= 1000000 && secret?.startsWith('whsec_') && secret.length >= 24);
  const parts = signature.split(',');
  const stamps = parts.filter((part) => /^t=\d{10}$/.test(part));
  const stamp = Number(stamps[0]?.slice(2));
  check(stamps.length === 1 && Math.abs(now / 1000 - stamp) <= 300);
  const expected = createHmac('sha256', secret).update(stamp + '.').update(raw).digest();

  check(parts.some((part) => /^v1=[0-9a-f]{64}$/.test(part) && timingSafeEqual(expected, Buffer.from(part.slice(3), 'hex'))));
  const event = JSON.parse(raw.toString('utf8'));
  check(event.livemode === live && /^evt_\w+$/.test(event.id));
  return event;
}

export function stripeEvent(raw, signature, secret, now) {
  return signedEvent(raw, signature, secret, now, false);
}

export function liveStripeEvent(raw, signature, secret, now) {
  return signedEvent(raw, signature, secret, now, true);
}

// Only accept verified Stripe events or server-generated rehearsal fixtures.
export function reconcile(deal, event) {
  const obj = event.data.object;
  const bill = deal.invoices.find((item) => item.id === obj.id);
  check(event.livemode === false && event.id && bill && obj.customer === deal.customer &&
    obj.currency === 'gbp' && obj.metadata?.agreement === deal.id && obj.amount_due === bill.amount &&
    Number.isSafeInteger(event.created) && event.created * 1000 >= bill.approvedAt - 999);

  if (deal.events.includes(event.id) || event.created < (bill.updated ?? 0)) {
    return false;
  }

  if (event.type === 'invoice.paid') {
    check(obj.status === 'paid' && obj.amount_paid === bill.amount && obj.amount_remaining === 0 && !obj.paid_out_of_band);
    bill.status = 'paid';
    bill.paid = obj.amount_paid;
  } else {
    check(event.type === 'invoice.payment_failed' && !bill.paid);
    bill.status = 'failed';
  }

  bill.updated = event.created;
  deal.events.push(event.id);
  return true;
}

export function reverse(deal, id, amount, disputed = false) {
  const bill = deal.invoices.find((item) => item.id === id);
  check(bill?.paid && Number.isSafeInteger(amount) && amount > 0 && amount <= bill.paid);
  deal.hold = disputed ? 'Disputed payment' : 'Refund review';

  if (!disputed) {
    bill.refunded = Math.max(bill.refunded, amount);
  }
}
