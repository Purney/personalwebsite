import { ownerReport, suggestions } from '../../../../packages/crm/server/assistant.js';
import { check } from '../../../../packages/crm/server/commercial.js';

export function reports({ board, deal, action, escape, money }) {
  const report = ownerReport(board, 'owner');
  const metrics = [
    ['Net collected', report.cash], ['One-off receipts', report.oneOff], ['Recurring receipts', report.recurring],
    ['Refunds', report.refunds], ['Outstanding', report.outstanding], ['Monthly recurring revenue', report.mrr],
    ['Next cycle forecast', report.forecast],
  ];
  const capacity = action('capacity', 'Save capacity plan', ({ available, planned }) => {
    check([available, planned].every((value) => /^\d{1,3}$/.test(value)));
    board.available = Number(available);
    deal.planned = Number(planned);
  }, { available: ['Available hours across clients', report.available ?? ''], planned: ['Delivery hours for this project', deal.planned ?? ''] });

  return `<section><h2>Owner reports</h2><p>Fictional portfolio · cumulative GBP</p>
    <ul>${metrics.map(([name, value]) => `<li>${name} · <b>${money(value)}</b></li>`).join('')}</ul>
    <p>${report.churn} ended subscriptions. Forecast excludes notice and payment holds.</p>
    <h3>Booking cohorts</h3><ul>${Object.entries(report.cohorts).map(([key, group]) =>
      `<li>${escape(key)} · ${Math.round(100 * group.paid / group.booked)}% paid
      <small>${group.booked} booked · ${group.attended} attended · ${group.qualified} qualified · ${group.proposed} proposed · ${group.paid} paid</small></li>`).join('')}</ul>
    <h3>Capacity this cycle</h3><p>${report.planned} delivery hours · ${(report.support / 60).toFixed(1)} hours of unused support allowance</p>
    ${report.available === null ? 'Set available hours to see the remaining capacity.' :
      ((report.available - report.planned) - report.support / 60).toFixed(1) + ' hours after reserving support.'}
    ${capacity}<h3>Agreement reviews</h3>${report.accounts.map((account) =>
      `<article><a href="/pipeline/${escape(account.id)}">${escape(account.agreement)}</a>
        <p>Recorded costs ${money(account.total)} · Cash less recorded costs ${money(account.contribution)}</p>
        <small>${account.missing.length ? 'Provisional · missing ' + account.missing.join(', ') : 'All core cost types recorded'}</small>
        <ul>${suggestions(account).map((text) => `<li>${text}</li>`).join('')}</ul></article>`).join('')}
    </section>`;
}
