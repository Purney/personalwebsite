import { examples } from './examples.js';
import { actions, alertFailure, applyAction, booked, day, linkReply } from '../../../packages/crm/server/tasks.js';

const base = Date.parse('2026-12-15T10:00:00Z');
const hour = 3600000;

export function sampleReply(lead, ambiguous = false) {
  return {
    id: 'demo-msg-' + lead.id + (ambiguous ? '-review' : '-one'),
    thread: 'demo-thread-' + lead.id, mailbox: 'hello@william-purnell.com',
    contacts: ambiguous ? [lead.id, 'demo-other'] : [lead.id],
    verified: true, approved: true,
  };
}

export function pipelineExamples() {
  const leads = examples.map((item) => booked(item, base + item.hours * hour, base));
  const [, sam, ellis, jo] = leads;

  applyAction(sam, 'missed', sam.start + hour);
  applyAction(ellis, 'attended', ellis.start + hour);
  applyAction(ellis, 'qualified', ellis.start + 2 * hour);
  applyAction(ellis, 'proposed', ellis.start + 3 * hour);
  linkReply(jo, sampleReply(jo, true), jo.start + hour);

  return { revision: 1, now: base + 60 * hour, leads };
}

export function simulationOptions(lead) {
  const options = {
    advance: 'Advance 1 day', weekAhead: 'Advance 7 days', later: 'Advance 60 days', reset: 'Reset all examples',
  };

  if (!lead.optedOut && !lead.issue && !['won', 'lost'].includes(lead.stage)) {
    options.reply = lead.thread ? 'Replay same reply' : 'Simulate verified reply';
    options.failure = 'Simulate failed delivery';
  }

  return options;
}

export function simulate(board, id, action) {
  const lead = board.leads.find((entry) => entry.id === id);

  if (!lead || typeof action !== 'string') {
    return false;
  }

  if (Object.hasOwn(actions(lead, board.now), action)) {
    applyAction(lead, action, board.now);
  } else if (!Object.hasOwn(simulationOptions(lead), action)) {
    return false;
  } else if (action === 'reset') {
    const initial = pipelineExamples();
    board.now = initial.now;
    board.leads = initial.leads;
    delete board.meetings;
    delete board.lastBatch;
  } else if (action === 'reply') {
    linkReply(lead, sampleReply(lead), board.now);
  } else if (action === 'failure') {
    alertFailure(lead, board.now);
  } else {
    board.now += { advance: 1, weekAhead: 7, later: 60 }[action] * day;
  }

  board.revision++;
  return true;
}
