import { verifyOwner } from '../verify-owner.js';
import { destination, revealDestination } from '../../../../packages/crm/server/bank-security.js';
import { received, ukToday } from '../../../../packages/crm/server/bank.js';
import { nextBankDraft } from '../../../../packages/crm/server/bacs.js';
import { ownerPage } from '../dashboard.js';
import { escape } from '../guidance.js';
import { money } from './live.js';

export const paymentPath = '/crm?report=payments';
export const invoicePath = '/crm?report=invoice-';

export function payeeForm(payee) {
  if (payee?.blocked) {
    return '<p role="alert">BACS invoicing is locked. The saved account failed verification. Do not share invoices.</p>';
  }

  if (payee) {
    return '<p>Bank transfer details set · Account ending ' + escape(payee.ending) + '</p>';
  }

  return `<details id="payee"><summary>Set up BACS invoices</summary>
    <p>Check these details against your business bank account. They will appear on every new BACS invoice. Once saved, the destination is locked.</p>
    <form method="post" autocomplete="off">
    <label>Account name<input name="name" maxlength="80" required></label>
    <div class="pair"><label>Sort code<input name="sort" inputmode="numeric" pattern="[0-9]{6}" placeholder="6 digits" required></label>
    <label>Account number<input name="account" inputmode="numeric" pattern="[0-9]{8}" placeholder="8 digits" required></label></div>
    <label><input type="checkbox" name="checked" value="yes" required> I verified the receiving account for William Purnell Ltd.</label>
    <button name="action" value="payee">Save and lock bank details</button></form></details>`;
}

export async function bankPanel(row, db, fresh) {
  const records = db.collection('preferences');
  const invoices = await records.find({ _id: /^bank:/, source: row._id }).sort({ number: -1 }).toArray();
  const draft = nextBankDraft(row, invoices);
  const payee = draft && await destination(db);
  const link = paymentPath + '-' + row.contactId;

  return `<section class="internal"><h2>Bank transfer billing</h2>
    ${draft ? `<h3>Ready for review · ${escape(draft.description)}</h3>
    <p>${escape(draft.customer)} · ${money(draft.amount)} · Supply date ${escape(draft.supply)} · Due 14 days after issue</p>
    ${payee?.blocked ? payeeForm(payee) : payee && !fresh ? verifyOwner('quote=' + row._id, 'issue an invoice') : payee ? `<form method="post">
      <input type="hidden" name="key" value="${draft.key}">
      <label>Customer billing address<textarea name="address" required maxlength="320" rows="3">${escape(invoices[0]?.address || '')}</textarea></label>
      <label><input type="checkbox" name="confirmed" value="yes" required> I checked the customer, amount, supply date and account ending ${escape(payee.ending)}. No duplicate invoice exists.</label>
      <button name="action" value="issue-bank">Issue invoice for manual sharing</button>
      <p>No email will be sent. Save the invoice as a PDF to share it.</p></form>` :
        '<a href="' + paymentPath + '#payee">Set up BACS invoices first</a>'}` :
      '<p>Invoices become available after signing and marking the sale won, final acceptance, then monthly from handover.</p>'}
    ${invoices.map((item) => `<p><a href="${invoicePath}${item._id.slice(5)}">${escape(item.number)} · ${money(item.amount)}</a> ·
      ${received(item) === item.amount ? 'Paid' : money(item.amount - received(item)) + ' outstanding'}</p>`).join('')}
    <a href="${link}">Record a payment or review transfers</a></section>`;
}

export async function invoicePage(db, id, actor) {
  const records = db.collection('preferences');
  const invoice = await records.findOne({ _id: 'bank:' + id });
  let payee;

  try {
    payee = await revealDestination(db, invoice, actor);
  } catch {
    return new Response('Invoice unavailable', { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
  }

  const supplier = invoice.supplier;
  const balance = invoice.amount - received(invoice);
  const styles = `
    .sheet{max-width:48rem;background:#fff;color:#121b32;padding:clamp(1rem,4vw,3rem);margin:1rem auto;overflow-wrap:anywhere}
    .sheet :is(h1,h2,h3,p,b,strong){color:#121b32;letter-spacing:normal;line-height:1.5}
    .sheet h1{font-size:1.8rem}.sheet h2{font-size:1.2rem}
    .sheet div{border-top:1px solid #aeb8c8;margin-top:1rem;padding-top:1rem;white-space:pre-line}
    @media print{.appbar,.skip,.internal,header,footer{display:none!important}body,main,.sheet{background:white!important;margin:0!important;padding:0!important}.sheet{font-size:11pt}}
  `;

  return ownerPage(`<div class="internal"><a href="${paymentPath}-${invoice.contactId}">← Payments</a>
    <p>Use Print → Save as PDF. Disable browser headers and footers. Check the PDF before sharing.</p>
    <details><summary>Message to copy</summary><p>${balance ?
      'Please find invoice ' + escape(invoice.number) + ' attached. Please pay ' + money(balance) +
      ' by bank transfer using the invoice number as your reference. Payment is due on ' + invoice.due + '.' :
      'Thank you for your payment. Invoice ' + escape(invoice.number) + ' is now paid in full.'}</p></details></div>
    <article class="sheet"><h1>Invoice ${escape(invoice.number)}</h1>
    <h2>${escape(supplier.companyName)}</h2><p>${escape(supplier.registration)}<br>${escape(supplier.registeredOffice)}<br>hello@william-purnell.com</p>
    <div><b>Bill to</b><br>${escape(invoice.customer)}<br>${escape(invoice.address)}</div>
    <div>Issued ${invoice.issued} · Due ${invoice.due}<br>Supply date ${invoice.supply}</div>
    <div>${escape(invoice.description)}<h2>Total ${money(invoice.amount)}</h2>${escape(invoice.tax)}<br>Balance due ${money(balance)}</div>
    <div><b>Bank transfer</b><br>${escape(payee.name)}<br>Sort code ${escape(payee.sort.match(/../g).join('-'))}<br>Account number ${escape(payee.account)}<br>Reference ${escape(invoice.number)}</div></article>`,
  styles, 'Invoice', false);
}

export function invoiceQueue(items) {
  return items.length ? `<section><h2>Ready to invoice</h2>${items.map((draft) =>
    `<p><a href="/crm?quote=${draft.source}#billing">${escape(draft.customer)} · ${escape(draft.description)} · ${money(draft.amount)}</a> · ${draft.supply}</p>`
  ).join('')}</section>` : '';
}

export function reminder(item) {
  const due = item.amount - received(item);

  if (!due || item.due >= ukToday()) {
    return '';
  }

  return `<details><summary>Review overdue reminder</summary>
    <p>Could you confirm when the outstanding ${money(due)} on invoice ${escape(item.number)} will be paid? It was due on ${item.due}. If you’ve already transferred it, please let me know the date and reference so I can check. Thank you, William.</p></details>`;
}
