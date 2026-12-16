import { check, digest, pennies } from './commercial.js';

export function logCost(deal, { ref, kind, value, date }) {
  check(/^[\w -]{1,70}$/.test(ref) && /^\d{4}-\d\d-\d\d$/.test(date) &&
    new Date(date).toISOString().startsWith(date) && ['day', 'hours', 'hosting', 'provider', 'fees', 'processing'].includes(kind));
  const entries = deal.costs ?? [];
  const same = entries.filter((entry) => entry.date === date);
  const labour = ['day', 'hours', 'processing'].includes(kind);
  const minutes = kind === 'day' ? 1440 : labour ? Math.round(Number(value) * 60) : 0;
  const amount = kind === 'day' ? deal.terms.daily : labour ? Math.round(minutes * deal.terms.hourly / 60) : pennies(value);

  check(!entries.some((item) => item.ref.toLowerCase() === ref.toLowerCase()));
  check(!labour || (minutes > 0 && minutes + same.reduce((total, item) => total + item.minutes, 0) <= 1440));
  check(Number.isSafeInteger(amount) && amount >= 0 && (kind !== 'day' || value === '1'));
  deal.costs = [...entries, { ref, date, kind, minutes, amount, rate: labour ? kind === 'day' ? deal.terms.daily : deal.terms.hourly : null }];
}

export function milestone(deal, label, demo, notes, now) {
  check(deal.ready && !deal.finalAccepted && demo && notes);
  const milestones = deal.milestones ?? [];
  const version = milestones.length + 1;
  const hash = digest([deal.id, label, demo, notes, deal.ready.acceptance, version]);
  deal.milestones = [...milestones, { version, label, demo, notes, hash, at: now }];
}

export function acceptMilestone(deal, hash, member, now) {
  const item = deal.milestones?.at(-1);
  check(item?.hash === hash && member === deal.member.agreement && item.published && !item.accepted &&
    !deal.tasks?.some((task) => !task.done && task.blocking));
  item.accepted = now;
}

export function publishedMilestones(deal) {
  return (deal.milestones ?? []).filter((item) => item.published).map(({ label, version, accepted }) =>
    ({ title: label, version, accepted: Boolean(accepted) }));
}

export function release(deal, version, health) {
  check(/^[\w.-]{1,60}$/.test(version) && ['healthy', 'down'].includes(health));
  const previous = deal.deployment;
  deal.deployment = {
    project: 'implementation-' + deal.id, version, health, secretRef: 'vault/' + deal.id,
    rollback: previous?.version === version ? previous.rollback : previous?.version ?? null,
  };
}
