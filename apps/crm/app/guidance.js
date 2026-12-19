import { priceGuide, serviceSplit } from '../../../packages/crm/server/offers.js';

const money = (n, currency = 'GBP') => new Intl.NumberFormat('en-GB', {
  style: 'currency', currency, maximumFractionDigits: 0,
}).format(n);

const time = (n) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'short',
}).format(n);

function escape(value) {
  return String(value ?? 'Unknown').replace(/[\u202a-\u202e\u2066-\u2069]/gu, '�')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function impact(capacity) {
  if (!capacity) {
    return '<h2>Potential value</h2><p>Unknown until the team confirms workload, staff costs and time saved.</p>';
  }

  const { people, times, minutes, rate, reduction, hours, value } = capacity;

  if (capacity.assumption) {
    const amount = value === null ? '' : ' · ' + money(value);
    const cost = rate === null ? 'Hourly cost unknown.' : 'At £' + rate + ' per hour.';

    return `<h2>Potential annual capacity</h2>
      <strong>${hours.toLocaleString('en-GB', { maximumFractionDigits: 1 })} hours${amount}</strong>
      <p>${escape(capacity.assumption)} × 46 working weeks.</p>
      <small>Guest target · ${cost} Check these assumptions before quoting.</small>`;
  }

  return `<h2>Potential annual capacity</h2>
    <strong>${hours.toLocaleString('en-GB', { maximumFractionDigits: 1 })} hours · ${money(value)}</strong>
    <p>${people} people × ${times} tasks per person per month × ${minutes} minutes × 12 months.</p>
    <small>Assumes ${reduction}% of that time could be recovered at ${money(rate)} per hour. This estimates capacity, not cash savings.</small>`;
}

function pricing(row, selected) {
  const sameScope = selected === row.brief.recommendation.offer ||
    (row.brief.recommendation.offer === 'discovery' && selected === row.requested);
  const guide = priceGuide(selected, row.context, sameScope ? row.brief.capacity : null);

  if (!guide) {
    return '<section class="pricing"><h2>Discovery first</h2><p>Confirm the recurring problem and the scope before suggesting a price.</p></section>';
  }

  const pounds = (pence) => Number.isSafeInteger(pence)
    ? (pence % 100 ? '£' + (pence / 100).toLocaleString('en-GB', { minimumFractionDigits: 2 }) : money(pence / 100))
    : 'Review scope';
  const alternatives = guide.alternatives.map((offer) =>
    `<li><b>${escape(offer.name)} · ${pounds(offer.fee)}${offer.monthly ? ' + ' + pounds(offer.monthly) + '/month' : ''}</b><br>${escape(offer.scope)}</li>`).join('');

  const split = serviceSplit(guide.suggested, guide.monthly);

  return `<section class="pricing" aria-label="Private pricing guidance">
    <small>Owner only · Indicative pricing</small>
    <h2>Pricing · ${escape(guide.name)}</h2>
    <dl class="price-list">
    <div><dt>${selected === 'audit' ? 'Audit minimum' : 'Minimum setup'}</dt><dd>${pounds(guide.minimum)}</dd></div>
    <div><dt>Suggested ${selected === 'audit' ? 'fee' : 'setup'}</dt><dd>${pounds(guide.suggested)}</dd></div>
    ${guide.monthly ? `<div><dt>Monthly minimum</dt><dd>${pounds(guide.monthly)}</dd></div>
    <div><dt>Suggested monthly</dt><dd>${pounds(guide.monthly)}</dd></div>` : ''}
    </dl>
    ${split ? `<p><b>For ongoing support</b> · ${pounds(split.setup)} setup and ${pounds(split.monthly)} per month.
      This moves about half the first-year amount above the minimums into service. The higher monthly fee continues after year one.</p>` : ''}
    <p>${escape(guide.rationale)}</p>
    ${guide.year ? `<p>Setup and 12 months of service · <b>${pounds(guide.year)}</b></p>
    <p>${guide.target === null
      ? 'Annual value unknown. Only the minimum is shown.'
      : '20% of ' + pounds(guide.annual) + ' annual value is ' + pounds(guide.target) + '. ' +
        (guide.year > guide.target ? 'The minimum applies.' : 'Deduct ' + pounds(guide.service) + ' for the first 12 monthly payments to get the setup fee.')}</p>
    <small>${pounds(guide.deposit)} deposit and ${pounds(guide.balance)} before handover. Monthly service starts at handover.</small>` : ''}
    ${guide.warning ? '<p class="caution">' + escape(guide.warning) + '</p>' : ''}
    ${guide.gap ? '<p class="caution">Setup is ' + pounds(guide.gap) + ' above the recorded limit. Confirm scope and funding before quoting.</p>' : ''}
    <p><b>Check on the call</b><br>${escape(guide.question)}</p>
    ${alternatives ? '<details><summary>Other offers to consider</summary><ul>' + alternatives + '</ul></details>' : ''}
    <small>Confirm scope and VAT treatment before quoting. Price list ${escape(guide.version)}.</small>
    </section>`;
}

export { escape, impact, money, pricing, time };
