import { examples } from './examples.js';
import { pipelineExamples } from './pipeline.js';
import { normaliseRecording } from '../../../packages/crm/server/fathom-source.js';
import { excerptKey } from '../../../packages/crm/server/meeting-review.js';
import { savedReview } from './meeting-results.js';
import { serviceAlerts } from '../../../packages/crm/server/usage.js';
import { analyse, confirmOutcome, dryRun, handoff, importBatch, reverseBatch } from '../../../packages/crm/server/fathom.js';

const leads = pipelineExamples().leads;

function event(lead) {
  return {
    ref: 'meeting-' + lead.id, start: lead.start, guest: lead.attendee,
    contact: lead.id + '@fictional.example', lead: lead.id,
  };
}

export const calendar = [event(leads[0]), event(leads[2]), event(leads[3])];

for (let n = 0; n < 7; n++) {
  calendar.push({
    ref: 'archive-' + n, start: Date.UTC(2026, 9, 2 + n * 7, 10),
    guest: 'Robin Lake', contact: 'robin@practice.example', lead: 'demo-existing',
  });
}

function recording(index, type, excerpts) {
  const binding = { ...calendar[index], recording: 101 + index };
  const { start, guest, contact } = binding;
  const response = {
    recording_id: binding.recording, scheduled_start_time: new Date(start).toISOString(),
    calendar_invitees: [{ email: contact, matched_speaker_display_name: guest }],
    transcript: excerpts.map((text, i) => ({
      speaker: { display_name: guest, matched_calendar_invitee_email: contact },
      timestamp: '00:' + String(2 + i * 3).padStart(2, '0') + ':15', text,
    })),
  };
  const parsed = normaliseRecording(response, [binding]);

  if (!parsed) {
    throw new Error('Unexpected fictional recording');
  }

  return { id: 'demo-call-' + (index + 1), type, ...parsed };
}

export const calls = [
  recording(0, 'Discovery', [
    'We redraw details because the latest revision is hard to find.',
    'Search by description and show the latest issued revision.',
    'We can consider £3,000 setup. Monthly spend needs approval.',
    'Both partners must sign off.',
    'I can share a redacted issue sheet and two PDFs.',
    'Please send a scope by 21 December 2026.',
    'Send a proposal for us to review.',
  ]),
  recording(1, 'Discovery', [
    'We enter each job twice.', 'Transfer approved jobs into Xero.', 'We have £3,500 for setup.',
    'Finance approved the monthly cost.', 'We are going ahead with the proposal.',
  ]),
  { ...recording(2, 'Discovery', ['We have decided against this project.']), ref: null },
  recording(3, 'Discovery', ['We redraw details because the latest revision is hard to find.', 'Both partners must sign off.']),
  recording(4, 'MVP', ['The prototype needs a revision filter.']),
  recording(5, 'Demo', ['Can we test on two projects?']),
  recording(6, 'Setup', ['Please restrict access to the delivery team.']),
  recording(7, 'Final demo', ['The final demo meets our acceptance criteria.']),
  recording(8, 'Handover', ['We need a recorded training session.']),
  recording(9, 'Review', ['Please check our next issue sheet.']),
];

export function meetingBoard() {
  const board = pipelineExamples();
  changeMeeting(board, calls[0].id, 'import');
  return board;
}

export function selectedCall(call, row) {
  return { ...call, lines: call.lines.filter((_, index) => !row?.excluded?.includes(index)) };
}

export function meetingInbox(board) {
  const notices = [];

  for (const row of board.meetings ?? []) {
    const call = calls.find((item) => item.id === row.id);

    if (!call || (!row.lead && row.reviewed)) {
      continue;
    }

    const add = (label) => notices.push({ id: call.id, guest: call.guest, label });

    if (row.deal) {
      serviceAlerts(row.deal, board.now).forEach(add);
    }

    if (!row.lead) {
      add('Check meeting match');
    } else if (!row.approved) {
      add('Review ' + call.type.toLowerCase() + ' notes');
    } else {
      if (row.snapshot !== excerptKey(selectedCall(call, row))) {
        add('Source changed · check approval');
        continue;
      }

      if (!row.confirmed && row.lead !== 'demo-existing' && analyse(selectedCall(call, row)).outcome !== 'Unclear') {
        add('Review outcome');
      }

      const lead = board.leads.find((item) => item.id === row.lead);

      if (row.message && !row.messageApproval && lead && !lead.thread && !lead.optedOut &&
          !lead.issue && lead.start === call.start && !['lost', 'won', 'dormant'].includes(lead.stage)) {
        add('Review follow-up draft');
      }

      for (const task of row.approved.tasks) {
        if (!task.doneAt) {
          add(task.label);
        }
      }
    }
  }

  return notices;
}

function followUp(call, notes) {
  if (!notes.quote) {
    return null;
  }

  return [
    'Hi ' + call.guest.split(' ')[0] + ',',
    'Thank you for walking me through your drawing archive. For the demonstration, I’d like to show how your team could find the latest issued detail using a short description.',
    'Could you share a redacted issue sheet and two matching sample PDFs through an agreed secure channel? Please leave out confidential project details.',
    'I’ll use those examples to check how revisions are recorded and confirm the proposed scope with you.',
    'Best wishes,\nWilliam',
  ].join('\n\n');
}

export function changeMeeting(board, id, action) {
  const call = calls.find((item) => item.id === id);
  const records = board.meetings ?? [];
  const row = records.find((item) => item.id === id);
  const lead = board.leads.find((item) => item.id === row?.lead);
  const batch = 'pilot-' + board.revision;

  if (!call) {
    return false;
  }

  const selected = selectedCall(call, row);
  const snapshot = excerptKey(selected);
  const review = savedReview(call);
  const outcome = analyse(selected).outcome;

  if (action === 'import') {
    const plan = dryRun(records, calls, calendar);

    if (plan.every((item) => item.status === 'Duplicate')) {
      return false;
    }

    importBatch(records, calls, calendar, batch);
    board.meetings = records;
    board.lastBatch = batch;
  } else if (action === 'reverse' && board.lastBatch) {
    board.meetings = reverseBatch(records, board.lastBatch);
    board.lastBatch = null;
  } else if (!row) {
    return false;
  } else if (!row.lead && !row.reviewed && action === 'hold') {
    row.reviewed = true;
  } else if (row.lead && !row.approved && call.lines.some((_, i) => action === 'toggle-' + i)) {
    const index = Number(action.slice(7));
    const excluded = new Set(row.excluded);

    if (excluded.has(index)) {
      excluded.delete(index);
    } else {
      excluded.add(index);
    }

    row.excluded = [...excluded];
    row.reviewed = true;
  } else if (row.approved && row.snapshot !== snapshot) {
    return false;
  } else if (action === 'approveMessage' && row.message && !row.messageApproval && lead &&
      !lead.issue && !lead.optedOut && lead.attendance === 'attended' && lead.start === call.start &&
      !['lost', 'won', 'dormant'].includes(lead.stage) && !lead.thread) {
    row.messageApproval = { at: board.now, body: row.message, owner: lead.owner };
  } else if (row.approved && row.approved.tasks.some((task, index) => !task.doneAt && action === 'finish-' + index)) {
    const index = Number(action.slice(7));
    row.approved.tasks[index].doneAt = board.now;
  } else if (action === 'approveNotes' && row.lead && !row.approved && selected.lines.length &&
      (row.lead === 'demo-existing' || (lead && !lead.optedOut && lead.start === call.start &&
        lead.attendance !== 'missed' && !['lost', 'won'].includes(lead.stage)))) {
    row.approved = handoff(selected, examples.find((item) => item.id === row.lead));
    row.snapshot = snapshot;
    row.message = !row.excluded?.length ? followUp(selected, row.approved) : null;
    row.approvedAt = board.now;
  } else if (action === 'confirmOutcome' && row.lead && outcome !== 'Unclear' &&
      (!review || review.suggested === outcome)) {
    return confirmOutcome(board, row, selected);
  } else {
    return false;
  }

  return true;
}
