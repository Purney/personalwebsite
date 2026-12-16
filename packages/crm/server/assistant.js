import { check, settled } from './commercial.js';
import { cycle, serviceAlerts } from './usage.js';
import { prioritise } from './research-ai.js';

const advice = {
  reconcile: 'Review the payment exception before changing service or access.',
  costs: 'Record missing costs before relying on this margin.',
  retention: 'Review cancellation, the client export and the document access deadline.',
  support: 'Check the support queue and release status.',
  review: 'Prepare a review of results against the signed acceptance test.',
  capacity: 'Discuss a separate quote for additional issue-sheet processing.',
  expansion: 'Check whether a separately scoped enhancement would resolve repeated requests.',
};

function summary(row, now) {
  const { deal } = row;
  const costs = deal.costs ?? [];
  const missing = ['labour', 'hosting', 'provider', 'fees'].filter((kind) =>
    !costs.some((entry) => kind === 'labour' ? ['day', 'hours'].includes(entry.kind) : entry.kind === kind));
  const total = costs.reduce((sum, entry) => sum + entry.amount, 0);
  let oneOff = 0;
  let recurring = 0;
  let refunds = 0;
  let due = 0;

  for (const bill of deal.invoices) {
    if (bill.subscription) {
      recurring += bill.paid;
    } else {
      oneOff += bill.paid;
    }

    refunds += bill.refunded;
    due += bill.amount - bill.paid;
  }

  const ended = Boolean(deal.end && deal.end <= now);
  const active = deal.subscription && !ended && !deal.hold;
  const mrr = active ? deal.subscription.amount : 0;
  const net = oneOff + recurring - refunds;
  const flags = [];

  if (deal.hold || due) {
    flags.push('reconcile');
  }

  if (missing.length) {
    flags.push('costs');
  }

  if (deal.end) {
    flags.push('retention');
  }

  if (active && serviceAlerts(deal, now).length) {
    flags.push('support');
  }

  if (active && !deal.end) {
    if (now >= deal.reviewDue && !deal.review) {
      flags.push('review');
    }

    if (deal.overage || cycle(deal, now).remaining < 30) {
      flags.push('capacity');
    }

    if (deal.tickets?.filter((ticket) => ticket.tag === 'New work').length >= 2) {
      flags.push('expansion');
    }
  }

  return {
    id: row.id, agreement: deal.id, net, due, refunds, oneOff, recurring, total, mrr, ended,
    contribution: net - total, missing, flags, forecast: deal.end ? 0 : mrr,
    planned: deal.planned ?? 0, support: active ? cycle(deal, now).remaining : 0,
  };
}

export function ownerReport(board, role) {
  check(role === 'owner');
  const rows = (board.meetings ?? []).filter((row) => row.deal);
  const accounts = rows.map((row) => summary(row, board.now));
  const sum = (key) => accounts.reduce((total, item) => total + item[key], 0);
  const cohorts = {};

  for (const lead of board.leads) {
    const key = lead.id.slice(5) + ' · ' + new Date(lead.history[0].at).toISOString().slice(0, 7);
    const group = cohorts[key] ??= { booked: 0, attended: 0, qualified: 0, proposed: 0, paid: 0 };
    const deals = rows.filter((row) => row.lead === lead.id).map((row) => row.deal);
    const proposed = deals.some((deal) => deal.approval) || lead.history.some((entry) => entry.label === 'Mark proposed');
    group.booked++;
    group.attended += Number(lead.attendance === 'attended' || lead.history.some((entry) => entry.label === 'Confirm attendance'));
    group.qualified += Number(proposed || lead.history.some((entry) => entry.label === 'Mark qualified'));
    group.proposed += Number(proposed);
    group.paid += Number(deals.some((deal) => settled(deal, 'deposit')));
  }

  return {
    accounts, cohorts, cash: sum('net'), oneOff: sum('oneOff'), recurring: sum('recurring'), refunds: sum('refunds'),
    outstanding: sum('due'), mrr: sum('mrr'), churn: accounts.filter((item) => item.ended).length,
    forecast: sum('forecast'), planned: sum('planned'), support: sum('support'), available: board.available ?? null,
  };
}

// Resolve ownership on the server before reading any record. The model may rank
// one approved category. It cannot receive identifiers, notes, messages or tools.
export async function answer(request, auth, read, agreement, ai) {
  if (!await auth.resolveOwner(request)) {
    return null;
  }

  const report = ownerReport(await read(), 'owner');
  const account = report.accounts.find((item) => item.agreement === agreement);

  if (!account?.flags.length) {
    return null;
  }

  const first = ai ? await prioritise(ai)(account.flags) : null;
  return { source: account.id, text: advice[first ?? account.flags[0]] };
}

export function suggestions(account) {
  return account.flags.map((flag) => advice[flag]);
}
