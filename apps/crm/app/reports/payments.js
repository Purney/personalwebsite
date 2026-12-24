import { balances, bankInvoices, received, recordBank, ukToday } from '../../../../packages/crm/server/bank.js';
import { liveConfigured, liveReport } from '../../../../packages/crm/server/stripe-live.js';
import { boundedText } from '../../../../packages/crm/server/recording-review.js';
import { validId } from '../../../../packages/crm/server/portal-access.js';
import { ownerPage } from '../dashboard.js';
import { escape } from '../guidance.js';
import { payments, money } from './live.js';

const path = '/crm?report=payments';
const styles = `
.bank{overflow-wrap:anywhere}
.bank .pair{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr))}
.bank label{display:block;margin:.8rem 0}
.bank :is(input:not([type=checkbox]),select){display:block;width:100%;min-width:0;font:inherit;background:var(--ink);color:var(--paper);padding:.65rem;border:1px solid #7386a9;margin-top:.35rem}
.bank article{border-top:1px solid var(--line);padding:1.25rem 0}
.bank summary{color:var(--accent);cursor:pointer;padding:.8rem 0}
.bank .total{font-size:1.65rem;display:block;color:var(--accent)}
`;

function day(value) {
  return new Date(value).toLocaleDateString('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
}

export function bankHistory(rows, clients) {
  const today = ukToday();

  return rows.map((row) => {
    const paid = received(row);
    const due = row.amount - paid;
    const state = !due ? 'Paid' : row.due < today ? 'Overdue' : paid ? 'Part paid' : 'Awaiting payment';
    const link = path + '-' + row.contactId;

    return `<article><h3>${escape(row.number)} · ${money(row.amount)} · ${state}</h3>
      ${clients ? '<a href="/crm?clients=' + row.contactId + '">' + escape(clients.get(row.contactId) || 'Client record') + '</a>' : ''}
      <p>${escape(row.description)} · Issued ${day(row.issued)}${due ? ' · ' + money(due) + ' due ' + day(row.due) : ''}</p>
      ${row.receipts.map((item) => '<p>BACS · ' + money(item.amount) + ' received ' + day(item.paid) + '</p>').join('')}
      ${due && clients ? `<details><summary>Record bank transfer</summary>
        <form method="post" action="${link}">
        <input type="hidden" name="number" value="${escape(row.number)}">
        <input type="hidden" name="contact" value="${row.contactId}">
        <input type="hidden" name="version" value="${row.receipts.length}">
        <div class="pair"><label>Received on<input type="date" name="paid" required min="${row.issued}" max="${today}"></label>
        <label>Amount received (£)<input type="number" name="amount" min="0.01" max="${(due / 100).toFixed(2)}" step="0.01" required></label></div>
        <label><input type="checkbox" name="checked" required value="yes"> I checked this transfer cleared and isn’t already counted in Stripe.</label>
        <button name="action" value="receipt">Save receipt</button></form></details>` :
        due ? '<a href="' + link + '">Record bank transfer</a>' : ''}</article>`;
  }).join('');
}

export async function paymentPage(request, db, actor, selected) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const url = path + (selected ? '-' + selected : '');

  if (request.method === 'POST') {
    try {
      if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
        return new Response(null, { status: 415, headers });
      }

      const form = new URLSearchParams(await boundedText(request.body, 6000));

      if (selected && selected !== form.get('contact')) {
        return new Response(null, { status: 409, headers });
      }

      await recordBank(db, actor, form);
      return new Response(null, { status: 303, headers: { ...headers, Location: url } });
    } catch {
      return ownerPage('<h1>Could not confirm this entry</h1><p>Check for a duplicate invoice or receipt, then check the dates and outstanding balance.</p><a href="' + url + '">Review payments</a>', styles, 'Payments');
    }
  }

  const ids = await db.collection('opportunities').distinct('contactId', { outcome: 'client' });
  const contacts = await db.collection('contacts').find({ _id: { $in: ids.filter(validId) } },
    { projection: { name: 1, suppliedCompany: 1 } }).sort({ suppliedCompany: 1, name: 1 }).toArray();
  const clients = new Map(contacts.map((item) => [item._id, item.suppliedCompany || item.name]));

  if (selected && !clients.has(selected)) {
    return new Response(null, { status: 404, headers });
  }

  const preference = selected && await db.collection('preferences').findOne({ _id: 'pay-method:' + selected });
  const rows = await bankInvoices(db, selected);
  const total = balances(rows);
  const report = !selected && liveConfigured() ? await liveReport(db).catch(() => null) : null;

  return ownerPage(`<div class="bank desk"><h1>Payments</h1>
    ${selected ? '<p>' + escape(clients.get(selected)) + ' · <a href="' + path + '">All payments</a></p>' : ''}
    ${selected ? `<form method="post"><input type="hidden" name="contact" value="${selected}">
      <label>Preferred payment method<select name="method">
      ${['Ask', 'BACS', 'Stripe'].map((method) => '<option' + (preference?.method === method ? ' selected' : '') + '>' + method + '</option>').join('')}</select></label>
      <p>For planning only. Confirm terms per invoice. This does not change signed agreements or automatic collections.</p>
      <button name="action" value="preference">Save preference</button></form>` : ''}
    <section><h2>Bank transfers</h2><div class="pair">
    <p>Received by BACS<b class="total">${money(total.paid)}</b></p>
    <p>Outstanding<b class="total">${money(total.due)}</b></p></div>
    ${clients.size ? `<details${selected && !rows.length ? ' open' : ''}><summary>Record an invoice</summary>
    <p>Enter an invoice already issued for bank transfer. This sends nothing and leaves Stripe and portal access unchanged.</p>
    <form method="post"><div class="pair"><label>Client<select name="contact" required><option value="">Select client</option>
    ${[...clients].filter(([id]) => !selected || selected === id).map(([id, name]) =>
      '<option value="' + id + '"' + (id === selected ? ' selected' : '') + '>' + escape(name) + '</option>').join('')}</select></label>
    <label>Invoice number<input name="number" required maxlength="60"></label></div>
    <label>Project and service<input name="description" required maxlength="140"></label>
    <div class="pair"><label>Issued on<input type="date" name="issued" required max="${ukToday()}"></label>
    <label>Due on<input type="date" name="due" required></label>
    <label>Invoice total (£)<input type="number" name="amount" step="0.01" min="0.01" max="9999999.99" required></label></div>
    <button name="action" value="invoice">Save invoice</button></form></details>` :
      '<a href="/crm?clients=client">Add an existing client</a>'}
    ${bankHistory(rows, clients) || '<p>No bank transfer invoices yet.</p>'}</section>
    ${selected ? '<a href="/crm?clients=' + selected + '">Return to client</a>' :
      '<section>' + await payments(report, db) + '<p><a href="/crm?clients=all">Open a client’s quote for Stripe billing</a></p><a href="/crm?report=stripe-sandbox">Review Stripe sandbox payments</a></section>'}
    </div>`, styles, 'Payments');
}
