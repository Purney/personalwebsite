import { escape } from '../pipeline/view.js';
import { onboarding } from './onboarding.js';
import { delivery } from './delivery.js';
import { handoverView } from './handover.js';
import { service } from './support.js';
import { access } from '../../../../packages/crm/server/usage.js';
import { reports } from '../reports/view.js';
import { examples } from '../../preview/examples.js';
import { calls } from '../../preview/meetings.js';
import { priceGuide } from '../../../../packages/crm/server/offers.js';
import { estimate } from '../../../../packages/crm/server/research.js';
import { check, revise, approve, sign, invoice, reconcile, reverse, settled } from '../../../../packages/crm/server/commercial.js';

export const money = (amount) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(amount / 100);

function fixturePayment(deal, bill, now, paid = true) {
  const type = paid ? 'invoice.paid' : 'invoice.payment_failed';
  return reconcile(deal, {
    id: 'evt_' + bill.id + (paid ? 'paid' : 'failed'), created: Math.floor(now / 1000), type, livemode: false,
    data: { object: {
      id: bill.id, customer: deal.customer, currency: 'gbp', metadata: { agreement: deal.id },
      status: paid ? 'paid' : 'open', amount_due: bill.amount, amount_paid: paid ? bill.amount : 0,
      amount_remaining: paid ? 0 : bill.amount,
    } },
  });
}

function commercial({ deal, row, now, action, guide }) {
  const current = deal.versions.at(-1);
  const terms = current?.terms;
  const summary = terms ? `<article><strong>Version ${terms.version} · ${deal.signature ? 'Signed' : deal.approval ? 'Approved' : 'Draft'}</strong>
    <h3>${money(terms.setup)} setup · ${money(terms.monthly)} monthly</h3>
    <p>${money(terms.deposit)} deposit · ${money(terms.balance)} before handover</p>
    <p>${escape(terms.scope)}</p><p>Acceptance · ${escape(terms.acceptance)}</p>
    <p>Required · ${escape(terms.prerequisites)}</p><p>Excluded · ${escape(terms.exclusions)}</p>
    <p>${escape(terms.tax)} · Valid until ${new Date(terms.expires).toISOString().slice(0, 10)}</p>
    <p>${terms.support} Monthly payments start at handover. One calendar month’s notice.</p>
    <p>Response target · ${escape(terms.response)} · Extra work ${money(terms.hourly)}/hour or ${money(terms.daily)}/day</p>
    <small>${current.hash}</small></article>` : '';

  if (!deal.signature) {
    const edit = action('revise', terms ? 'Save new version' : 'Create draft', (fields) => revise(deal, fields, now), {
      scope: ['Scope', terms?.scope ?? row.approved.requirements.join('. ')],
      inputs: ['Required inputs', terms?.prerequisites ?? row.approved.missing.join(', ')],
      exclusions: ['Exclusions', terms?.exclusions ?? 'Changes beyond the agreed scope'],
      acceptance: ['Acceptance test', terms?.acceptance ?? 'Demonstrate the agreed workflow on approved samples'],
      setup: ['Setup (£)', (terms?.setup ?? guide.suggested) / 100],
      monthly: ['Monthly (£)', (terms?.monthly ?? guide.monthly) / 100],
      hourly: ['Hourly rate (£)', (terms?.hourly ?? 5000) / 100], daily: ['Day rate (£)', (terms?.daily ?? 35000) / 100],
      tax: ['Tax wording', terms?.tax ?? 'Tax status pending confirmation'],
      response: ['Response target', terms?.response ?? 'To agree with client'],
    });

    return summary + (terms ? (deal.approval
      ? action('sign', 'Simulate client signature', () => sign(deal, current.hash, deal.contact, now))
      : action('approve', 'Approve exact version', () => approve(deal, now))) : '') +
      `<details ${terms ? '' : 'open'}><summary>Edit terms · new versions require fresh approval</summary>
      <p>Suggested setup ${money(guide.suggested)} plus ${money(guide.monthly)} monthly. ${escape(guide.warning)}</p>${edit}</details>`;
  }

  return summary + (deal.invoices.length ? '' : action('deposit', 'Approve deposit invoice', () =>
    invoice(deal, 'deposit', 'in_deposit_' + deal.id, now)));
}

const sections = [onboarding, delivery, handoverView, service];

function workspace(board, id, readOnly = false) {
  const row = board.meetings?.find((item) => item.id === id);
  const lead = board.leads.find((item) => item.id === row?.lead);
  const example = examples.find((item) => item.id === row?.lead);
  const call = calls.find((item) => item.id === id);

  if (!row?.approved?.requirements.length || !example || !lead || !call || call.type !== 'Discovery' ||
      !['demo-detail', 'demo-general'].includes(lead.id)) {
    return null;
  }

  const now = board.now;
  const offer = lead.id.slice(5);
  const guide = priceGuide(offer, null, estimate(example.answers));
  const deal = row.deal ?? {
    offer, id: id.replaceAll('-', '_') + '_' + board.revision, contact: call.contact, customer: 'cus_' + lead.id,
    versions: [], invoices: [], events: [], history: [],
  };
  const commands = new Map();

  function action(key, label, run, fields = {}) {
    if (readOnly) {
      return '';
    }

    const name = 'work-' + key;
    check(!commands.has(name));
    commands.set(name, { label, run, fields });

    return `<form action="/pipeline/${id}" method="post">
      <input type="hidden" name="revision" value="${board.revision}">
      ${Object.entries(fields).map(([field, [title, value]]) =>
        `<label>${escape(title)}<input required maxlength="350" name="${field}" value="${escape(value)}"></label>`).join('')}
      <button name="action" value="${name}">${escape(label)}</button></form>`;
  }

  const ctx = { deal, row, lead, board, now, action, guide, money, escape, fixturePayment };
  const available = !lead.optedOut && !lead.issue && lead.start === call.start &&
    lead.attendance === 'attended' && lead.stage !== 'lost' && row.confirmed;

  if (!available && !row.deal) {
    return { html: '<section><h2>Agreement</h2>Confirm attendance and the meeting outcome to prepare terms.</section>', commands };
  }

  const bills = deal.invoices.map((bill, i) => `<article><strong>${escape(bill.kind)} · ${money(bill.amount)} · ${bill.status}</strong>
    ${bill.refunded ? '<p>Refunded ' + money(bill.refunded) + '</p>' : ''}
    ${deal.hold ? '' : bill.status === 'paid'
      ? action('refund-' + i, 'Simulate refund · ' + bill.kind, () => reverse(deal, bill.id, bill.paid))
      : action('pay-' + i, 'Simulate settlement · ' + bill.kind, () => fixturePayment(deal, bill, now))}
    </article>`).join('');
  const history = deal.history.slice().reverse().map((item) =>
    `<li>${escape(item.label)}<small>${new Date(item.at).toISOString()} · revision ${item.revision}</small></li>`).join('');
  const html = `<div class="pipeline engagement"><h2>Client workspace · ${escape(lead.company)}</h2>
    <p>Fictional agreement · No legal signature, email or payment will be issued.</p>
    <div class="panels"><div><section><h2>Agreement</h2>${commercial(ctx)}</section>
    ${settled(deal, 'deposit') ? sections.filter((render) => !deal.end || access(deal, now) === 'active' || render === service)
      .map((render) => render(ctx)).join('') : ''}</div>
    <aside><section><h2>Payments</h2>${deal.hold ? '<mark>Review required · access paused</mark>' : ''}
    ${bills || '<p>Awaiting signed terms.</p>'}</section>
    <section><h2>Decision history</h2><ol>${history}</ol></section>
    ${row.deal ? reports(ctx) : ''}</aside></div></div>`;

  return { html, commands, deal, row };
}

export function engagementView(board, id, readOnly = false) {
  return workspace(board, id, readOnly)?.html ?? '';
}

export function updateEngagement(board, id, fields) {
  try {
    const state = workspace(board, id);
    const command = state?.commands.get(fields.get('action'));
    check(command && fields.size === Object.keys(command.fields).length + 2 &&
      fields.get('revision') === String(board.revision) && new Set(fields.keys()).size === fields.size);
    const inputs = {};

    for (const key of Object.keys(command.fields)) {
      const value = fields.get(key)?.trim();
      check(value && value.length <= 350 && !/[\u0000-\u001f]/.test(value));
      inputs[key] = value;
    }

    command.run(inputs);
    state.deal.history.push({ at: board.now, label: command.label, revision: board.revision });
    state.row.deal = state.deal;
    board.revision++;
    return true;
  } catch {
    return false;
  }
}
