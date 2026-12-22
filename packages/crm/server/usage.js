import { nextMonth } from './billing.js';
import { check, day, settled } from './commercial.js';

export function access(deal, now) {
  if (!deal.member || !settled(deal, 'deposit') || deal.revoked) {
    return 'closed';
  }

  if (deal.end && now >= deal.end) {
    return now < deal.end + 60 * day ? 'documents' : 'closed';
  }

  return 'active';
}

export function cycle(deal, now, limit = 120) {
  const start = deal.subscription.started;
  check(now >= start);
  const date = new Date(now);
  const anchor = new Date(start);
  let months = (date.getUTCFullYear() - anchor.getUTCFullYear()) * 12 + date.getUTCMonth() - anchor.getUTCMonth();

  if (nextMonth(start, months) > now) {
    months--;
  }

  const from = nextMonth(start, months);
  const used = (deal.usage ?? []).filter((entry) => entry.from === from).reduce((sum, entry) => sum + entry.included, 0);
  return { from, remaining: limit - used };
}

export function reserve(deal, now, minutes, ref, approval = null) {
  check(access(deal, now) === 'active' && Number.isInteger(minutes) && minutes > 0 && minutes <= 1440 &&
    ref && !deal.usage?.some((entry) => entry.ref === ref));
  const { from, remaining } = cycle(deal, now);
  const included = Math.min(remaining, minutes);
  const amount = Math.ceil((minutes - included) * deal.terms.hourly / 60);

  if (amount && !approval) {
    deal.overage = { from, minutes, ref, amount };
    return;
  }

  check(!approval || (deal.overage === approval && approval.from === from && approval.amount === amount &&
    approval.minutes === minutes && approval.ref === ref));
  const previous = deal.usage ?? [];
  deal.usage = [...previous, {
    ref, from, minutes, included, amount, at: now, approved: Boolean(approval), version: previous.length + 1,
    previous: previous.filter((entry) => entry.applied && !entry.rolledBack).at(-1)?.ref ?? null,
  }];
  deal.overage = null;
}

export function supportTag(title) {
  return /new feature|add |enhance/i.test(title) ? 'New work'
    : /error|broken|bug|failure/i.test(title) ? 'Defect'
      : /issue sheet/i.test(title) ? 'Issue sheet' : /hosting|offline|down/i.test(title) ? 'Hosting' : 'Question';
}

export function inbound(deal, message, now) {
  check(access(deal, now) === 'active' && deal.subscription && message.id &&
    !deal.tickets?.some((item) => item.id === message.id));
  const ambiguous = message.contacts.length !== 1 || message.contacts[0] !== deal.contact || !message.verified;
  const title = ambiguous ? 'Manual match required' : message.subject.slice(0, 160);
  const tag = supportTag(title);
  deal.tickets = [...(deal.tickets ?? []), {
    id: message.id, title, tag: ambiguous ? 'Unmatched' : tag, status: 'draft', history: [{ at: now, state: 'draft' }],
  }];
}

export function serviceAlerts(deal, now) {
  const alerts = [];

  if (deal.deployment?.health === 'down') {
    alerts.push('Deployment down');
  }

  if (deal.usage?.some((entry) => entry.failed && !entry.rolledBack)) {
    alerts.push('Issue sheet update failed');
  }

  for (const ticket of deal.tickets ?? []) {
    if (ticket.status === 'draft' || (ticket.status === 'open' && ticket.due && ticket.due <= now)) {
      alerts.push(ticket.status === 'draft' ? 'Review ticket draft' : 'Ticket overdue');
    }
  }

  if (deal.invoices.some((bill) => bill.status === 'failed')) {
    alerts.push('Review failed payment');
  }

  return alerts;
}

export function notice(deal, now) {
  check(deal.subscription && !deal.end && access(deal, now) === 'active');
  deal.notice = now;
  deal.end = nextMonth(now);
  deal.revokeAt = deal.end + 60 * day;
}
