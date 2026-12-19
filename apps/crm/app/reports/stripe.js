import { sandboxReport } from '../../../../packages/crm/server/stripe-reconciliation.js';
import { exerciseRecord, issueExample, nextExercise } from '../../../../packages/crm/server/stripe-exercise.js';
import { boundedText } from '../../../../packages/crm/server/recording-review.js';
import { ownerPage } from '../dashboard.js';
import { escape } from '../guidance.js';

const currency = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
const money = (pence) => Number.isSafeInteger(pence) ? currency.format(pence / 100) : 'Amount unavailable';

function stage(row) {
  if (!row.stage) {
    return 'No agreement match';
  }

  if (row.stage === 'monthly') {
    return row.reason === 'subscription_create' ? 'First monthly payment' : 'Monthly renewal';
  }

  return row.stage === 'balance' ? 'Final balance' : 'Deposit';
}

function exercise(run, rows) {
  const next = nextExercise(run, rows);

  if (!next) {
    return run.balance ? '<p>Both test invoices were created. Review the results below.</p>'
      : '<p>The balance is locked until the deposit matches. Check payment in the Stripe sandbox.</p>';
  }

  const operation = next === 'deposit' ? 'Create a fictional customer and deposit invoice'
    : 'Confirm fictional final acceptance and create the balance invoice';

  return `<form method="post">
    <p>${operation}. No email, automatic charge or client access.</p>
    <label><input type="checkbox" name="approve" value="yes" required> I approve this test invoice.</label>
    <p><button name="stage" value="${next}">Create £1,375 test ${next}</button></p>
  </form>`;
}

export async function stripeReview(request, db, actor) {
  if (request.method === 'POST') {
    const headers = { 'Cache-Control': 'private, no-store' };

    if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
      return new Response(null, { status: 415, headers });
    }

    try {
      const form = new URLSearchParams(await boundedText(request.body, 512));

      if (form.size !== 2 || form.get('approve') !== 'yes' || !form.has('stage')) {
        return new Response(null, { status: 400, headers });
      }

      await issueExample(db, actor, form.get('stage'));
      return new Response(null, { status: 303, headers: { ...headers, Location: '/crm?report=stripe-sandbox' } });
    } catch {
      return new Response('Test unavailable. Check the Stripe sandbox and refresh the report before retrying.', {
        status: 409, headers,
      });
    }
  }

  const { rows, matchedPence, unmatchedReversals } = await sandboxReport(db);
  const run = await exerciseRecord(db);
  const reviews = rows.filter((row) => !['Matched', 'Pending', 'Void'].includes(row.state));
  const items = rows.slice(0, 100).map((row) => `<article>
    <strong>${escape(row.state)}</strong>
    <h2>${stage(row)} · ${money(row.amount)}</h2>
    <span>Invoice reference ${escape(row.invoice.slice(0, 12))}
      ${row.agreement ? ' · Agreement ' + escape(row.agreement.slice(0, 12)) : ''}</span>
    ${row.refunded ? '<p>Refunded to date ' + money(row.refunded) + '</p>' : ''}
  </article>`);

  return ownerPage(`<a href="/crm?report=overview">← Business overview</a>
    <h1>Stripe sandbox</h1>
    <p>Test payments only. These records do not count towards revenue or change client access.</p>
    <div class="grid"><section><h2>Recent invoices</h2>
      ${items.join('') || '<p>No test invoices received yet.</p>'}
      ${rows.length > 100 ? '<p>Showing the latest 100 invoices.</p>' : ''}
    </section><aside class="brief"><section class="pricing">
      <h2>${money(matchedPence)} matched</h2>
      <p>${reviews.length} invoices need review. ${unmatchedReversals} payments have reversal records without a verified invoice.</p>
      <p>Check the Stripe customer, signed quote and payment stage. Older test invoices may lack these references.</p>
      <p>Refunds and disputes exclude the entire payment from the matched total until reviewed.</p>
    </section><section><h2>One-off sandbox check</h2>${exercise(run, rows)}</section></aside></div>`, '', 'Stripe sandbox');
}
