import { meetingBoard, changeMeeting } from '../../../apps/crm/preview/meetings.js';
import { simulate } from '../../../apps/crm/preview/pipeline.js';
import { updateEngagement } from '../../../apps/crm/app/projects/workspace.js';

export const terms = {
  setup: '2750', monthly: '350', scope: 'Search drawings', acceptance: 'Locate latest issue',
  inputs: 'Sample PDFs', exclusions: 'New workflows', hourly: '50', daily: '350', response: 'Agreed individually', tax: 'Example only',
};

export function journey(paid = true) {
  const board = meetingBoard();
  const id = 'demo-call-1';
  const row = board.meetings[0];

  changeMeeting(board, id, 'approveNotes');
  simulate(board, 'demo-detail', 'attended');
  changeMeeting(board, id, 'confirmOutcome');

  function act(key, values = {}) {
    const fields = new URLSearchParams({ action: 'work-' + key, revision: board.revision, ...values });
    return updateEngagement(board, id, fields);
  }

  if (paid) {
    for (const key of ['revise', 'approve', 'sign', 'deposit', 'pay-0']) {
      if (!act(key, key === 'revise' ? terms : {})) {
        throw new Error('Failed at ' + key);
      }
    }
  }

  return { board, act, row, id };
}

export function readyJourney() {
  const state = journey();
  const { act, row } = state;
  act('invite');
  act('activate');
  act('folder');

  for (const index of row.deal.inputs.keys()) {
    act('receive' + index);
    act('accept' + index);
  }

  act('ready');
  return state;
}

export function deliveredJourney() {
  const state = readyJourney();
  const { act } = state;
  act('deploy', { version: 'v1', health: 'healthy' });

  for (const demo of ['MVP', 'Final']) {
    act('milestone', { demo, notes: 'Passed' });
    act('publish');
    act('acceptDemo');
  }

  act('final');
  act('balance');
  return state;
}

export function activeJourney() {
  const state = deliveredJourney();
  state.act('pay-1');
  state.act('training', { contact: 'Support', training: 'Complete' });
  state.act('consent');
  state.act('handover');
  return state;
}
