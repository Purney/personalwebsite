import { actions, applyAction } from './tasks.js';
import { estimate } from './research.js';
import { priceGuide } from './offers.js';

// Closed vocabulary for the rehearsal. Only exact, attributed fictional excerpts
// can supply evidence. Nothing here invokes a model or executes transcript text.
const phrases = new Map([
  ['We redraw details because the latest revision is hard to find.', ['Pain', 'Repeated drawing work']],
  ['We can consider £3,000 setup. Monthly spend needs approval.', ['Budget', '£3,000 setup under consideration. Monthly unconfirmed.']],
  ['Both partners must sign off.', ['Stakeholders', 'Both partners']],
  ['Search by description and show the latest issued revision.', ['Requirement', 'Find the latest issued drawing by description']],
  ['I can share a redacted issue sheet and two PDFs.', ['Commitment', 'Request a redacted issue sheet and two sample PDFs']],
  ['Please send a scope by 21 December 2026.', ['Deadline', 'Review scope by 21 December 2026']],
  ['Send a proposal for us to review.', ['Decision', 'Follow-up']],
  ['We are going ahead with the proposal.', ['Decision', 'Won']],
  ['We have decided against this project.', ['Decision', 'Lost']],
  ['We enter each job twice.', ['Pain', 'Duplicate job entry']],
  ['Transfer approved jobs into Xero.', ['Requirement', 'Transfer approved jobs into Xero']],
  ['Finance approved the monthly cost.', ['Stakeholders', 'Finance approved recurring spend']],
  ['We have £3,500 for setup.', ['Budget', '£3,500 setup']],
  ['The prototype needs a revision filter.', ['Requirement', 'Filter by revision']],
  ['Can we test on two projects?', ['Commitment', 'Arrange a two-project test']],
  ['Please restrict access to the delivery team.', ['Requirement', 'Restrict access to the delivery team']],
  ['The final demo meets our acceptance criteria.', ['Feedback', 'Acceptance reported verbally']],
  ['We need a recorded training session.', ['Requirement', 'Confirm training and recording permissions']],
  ['Please check our next issue sheet.', ['Commitment', 'Review the next issue sheet']],
]);

export function analyse(call) {
  const evidence = call.lines.flatMap(({ speaker, time, text }) => {
    const fact = phrases.get(text);

    if (!fact || speaker !== call.guest || !/^(?:\d\d:)?[0-5]\d:[0-5]\d$/.test(time)) {
      return [];
    }

    return [{ speaker, time, text, kind: fact[0], value: fact[1] }];
  });
  const decisions = new Set(evidence.filter((row) => row.kind === 'Decision').map((row) => row.value));
  const outcome = decisions.size === 1 ? [...decisions][0] : 'Unclear';

  return { evidence, outcome };
}

export function matchMeeting(call, events) {
  const matches = events.filter((event) => event.ref && event.ref === call.ref &&
    Number.isSafeInteger(event.start) && event.start === call.start &&
    event.guest === call.guest && event.contact && event.contact === call.contact);

  return matches.length === 1 ? matches[0].lead : null;
}

export function dryRun(records, calls, events) {
  const seen = new Set(records.map((record) => record.id));

  return calls.map((call) => {
    const duplicate = seen.has(call.id);
    seen.add(call.id);
    const lead = matchMeeting(call, events);

    return { id: call.id, lead, status: duplicate ? 'Duplicate' : lead ? 'Matched' : 'Review' };
  });
}

export function importBatch(records, calls, events, batch) {
  const plan = dryRun(records, calls, events);

  if (!/^pilot-[1-9]\d*$/.test(batch) || records.some((row) => row.batch === batch)) {
    throw new Error('Invalid or reused batch');
  }

  for (const { id, lead, status } of plan) {
    if (status !== 'Duplicate') {
      records.push({ id, lead, batch });
    }
  }

  return plan;
}

export function reverseBatch(records, batch) {
  return records.filter((row) => row.batch !== batch || row.approved || row.reviewed);
}

export function handoff(call, example) {
  const { evidence, outcome } = analyse(call);
  const values = (kind) => [...new Set(evidence.filter((row) => row.kind === kind).map((row) => row.value))];
  const requirements = values('Requirement');
  const tasks = [...values('Commitment'), ...values('Deadline')].map((label) => ({ label, doneAt: null }));
  const missing = [];
  let quote = null;

  if (call.type === 'Discovery' && example && outcome !== 'Lost') {
    const detail = example.id === 'demo-detail';
    missing.push(...(detail
      ? ['Redacted issue sheet', 'Two sample PDFs', 'Monthly budget approval']
      : ['Sample approved job', 'Xero field mapping']));

    if (requirements.length && outcome === 'Follow-up' && detail) {
      const guide = priceGuide('detail', null, estimate(example.answers));
      quote = {
        name: guide.name, version: guide.version, setup: guide.suggested, monthly: guide.monthly,
        scope: requirements, warning: guide.warning,
      };
    }
  }

  return { requirements, tasks, missing, quote };
}

export function confirmOutcome(board, row, call) {
  const lead = board.leads.find((item) => item.id === row.lead);
  const outcome = analyse(call).outcome;
  const action = { Won: 'won', Lost: 'lost', 'Follow-up': 'remind' }[outcome];

  if (!lead || !row.approved || row.confirmed || row.id !== call.id || call.type !== 'Discovery' ||
      lead.start !== call.start || lead.attendance !== 'attended' || lead.issue ||
      !Object.hasOwn(actions(lead, board.now), action)) {
    return false;
  }

  applyAction(lead, action, board.now);
  row.confirmed = outcome;
  lead.history.push({ at: board.now, label: 'Meeting decision confirmed · ' + outcome });
  return true;
}
