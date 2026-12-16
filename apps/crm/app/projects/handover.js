import { accepted, handover, renew } from '../../../../packages/crm/server/billing.js';
import { invoice, settled } from '../../../../packages/crm/server/commercial.js';

function controls({ deal, action, now, money }) {
  if (!accepted(deal)) {
    return 'Confirm the final demo, clear blockers and record a healthy release.';
  }

  if (!deal.finalAccepted) {
    return action('final', 'Confirm final acceptance', () => {
      deal.finalAccepted = now;
    });
  }

  if (!deal.invoices.some((bill) => bill.kind === 'balance')) {
    return action('balance', 'Approve balance invoice · ' + money(deal.terms.balance),
      () => invoice(deal, 'balance', 'in_balance_' + deal.id, now));
  }

  if (!settled(deal, 'balance')) {
    return 'Waiting for final payment.';
  }

  if (!deal.training) {
    return action('training', 'Record setup and training', ({ contact, training }) => {
      deal.training = { contact, training, at: now };
    }, { contact: ['Support contact', deal.contact], training: ['Setup and training evidence', ''] });
  }

  if (!deal.consent) {
    return action('consent', 'Simulate client consent · ' + money(deal.terms.monthly) + ' monthly', () => {
      deal.consent = { hash: deal.signature.hash, at: now, contact: deal.contact };
    });
  }

  return action('handover', 'Confirm handover and start fictional subscription', () => handover(deal, now));
}

export function handoverView(ctx) {
  const { deal, action, now, money, fixturePayment } = ctx;

  if (!deal.ready || deal.ended) {
    return '';
  }

  if (!deal.subscription) {
    return '<section><h2>Handover</h2>' + controls(ctx) + '</section>';
  }

  const sub = deal.subscription;
  const outstanding = deal.invoices.filter((bill) => bill.subscription && !bill.paid);
  const reminders = outstanding.map((bill, i) => bill.status === 'failed'
    ? '<article>Payment needs review. Draft only — We couldn’t process your service payment. Please check your billing details through the secure billing page.</article>'
    : action('fail' + i, 'Simulate failed ' + bill.kind, () => fixturePayment(deal, bill, now, false)));
  const renewal = now >= sub.next && (!deal.end || sub.next < deal.end)
    ? action('renew', 'Record fictional renewal', () => renew(deal, now)) : '';
  const review = now >= deal.reviewDue && !deal.review
    ? action('review', 'Record review', ({ feedback }) => {
      deal.review = { feedback, at: now };
    }, { feedback: ['Private feedback', ''] }) : '';
  const permission = deal.review && !deal.permission
    ? action('permission', 'Record explicit testimonial permission', ({ evidence }) => {
      deal.permission = { evidence, at: now, text: deal.review.feedback };
    }, { evidence: ['Permission reference', ''] }) : '';

  return `<section><h2>Monthly service</h2><p>${money(sub.amount)} from ${new Date(sub.started).toISOString().slice(0, 10)}
    · Next cycle ${new Date(sub.next).toISOString().slice(0, 10)}</p>${reminders.join('')}${renewal}
    <p>Review due ${new Date(deal.reviewDue).toISOString().slice(0, 10)}</p>${review}
    ${deal.review ? '<article>Draft only — Would you be happy to share a short account of your experience and approve the exact wording for publication?</article>' : ''}
    ${permission}</section>`;
}
