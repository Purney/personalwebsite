import { check, day, digest, settled } from './commercial.js';

export function nextMonth(anchor, offset = 1) {
  const date = new Date(anchor);
  const target = new Date(anchor);
  target.setUTCMonth(date.getUTCMonth() + offset + 1, 0);
  target.setUTCDate(Math.min(date.getUTCDate(), target.getUTCDate()));
  return target.getTime();
}

export function accepted(deal) {
  const latest = deal.milestones?.at(-1);
  return latest?.label === 'Final demo' && latest.accepted && deal.deployment?.health === 'healthy' &&
    !deal.tasks?.some((task) => task.blocking && !task.done);
}

export function renew(deal, now) {
  const sub = deal.subscription;
  check(sub && !deal.hold && !deal.ended && now >= sub.next && (!deal.end || sub.next < deal.end));
  const cycle = sub.count + 1;
  const key = sub.key + '-' + cycle;
  check(!deal.invoices.some((bill) => bill.key === key));
  deal.invoices.push({
    key, kind: 'month ' + cycle, approvedAt: sub.next, id: 'in_' + deal.id + '_' + cycle,
    amount: sub.amount, status: 'open', paid: 0, refunded: 0, subscription: sub.id,
  });
  sub.count = cycle;
  sub.next = nextMonth(sub.started, cycle);
}

export function handover(deal, now) {
  check(deal.finalAccepted && accepted(deal) && !deal.subscription && deal.training &&
    deal.consent?.hash === deal.signature.hash && deal.consent.at <= now && settled(deal, 'deposit') &&
    settled(deal, 'balance') && digest(deal.terms) === deal.signature.hash);
  const key = deal.signature.hash + '-subscription';
  deal.subscription = { key, id: 'sub_' + deal.id, amount: deal.terms.monthly, started: now, next: now, count: 0 };
  deal.reviewDue = now + 30 * day;
  renew(deal, now);
}
