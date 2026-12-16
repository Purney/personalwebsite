// @vitest-environment node
import { createHmac } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { calls, changeMeeting, meetingBoard, meetingInbox } from '../../../apps/crm/preview/meetings.js';
import { meetingView } from '../../../apps/crm/app/pipeline/meetings.js';
import { savedReview } from '../../../apps/crm/preview/meeting-results.js';
import { simulate } from '../../../apps/crm/preview/pipeline.js';
import { normaliseRecording, queueReceipt, verifyReceipt } from './fathom-source.js';
import { classifyMeeting, reviewExcerpts } from './meeting-review.js';
import { classifyExcerpts, reserveCost } from './research-ai.js';

it('requires signed raw bytes, a recent timestamp and a unique delivery ID', async () => {
  const raw = Buffer.from('{"recording_id":42,"transcript":"private"}');
  const now = 1800000000000;
  const key = Buffer.alloc(32, 1);
  const secret = 'whsec_' + key.toString('base64');
  const signature = createHmac('sha256', key).update('event.1800000000.').update(raw).digest('base64');
  const headers = new Headers({
    'webhook-id': 'event', 'webhook-timestamp': '1800000000', 'webhook-signature': 'v2,ignored v1,' + signature,
  });
  const insertOne = vi.fn().mockResolvedValueOnce({}).mockRejectedValueOnce({ code: 11000 });
  const enqueue = () => queueReceipt({ insertOne }, raw, headers, secret, now);

  expect(verifyReceipt(raw, headers, secret, now + 301000)).toBeNull();
  expect(verifyReceipt(raw, headers, secret, now - 301000)).toBeNull();
  expect(verifyReceipt(Buffer.concat([raw, Buffer.from(' ')]), headers, secret, now)).toBeNull();
  expect(verifyReceipt(raw, headers, 'whsec_', now)).toBeNull();
  expect(await enqueue()).toBe('Queued');
  expect(insertOne.mock.calls[0][0]).toEqual({ _id: 'event', recording: 42, status: 'pending review' });
  expect(await enqueue()).toBe('Duplicate');
  headers.set('webhook-id', 'forged');
  expect(await enqueue()).toBe('Rejected');
  expect(insertOne).toHaveBeenCalledTimes(2);
});

it('omits internal speakers and holds unexpected or ambiguous recordings', () => {
  const binding = { ...calls[0], recording: 11 };
  const { contact, guest, start } = binding;
  const payload = {
    recording_id: 11, scheduled_start_time: new Date(start).toISOString(),
    calendar_invitees: [{ email: contact, matched_speaker_display_name: guest }],
    transcript: [
      { speaker: { display_name: guest, matched_calendar_invitee_email: 'wrong' }, text: 'Internal' },
      { speaker: { display_name: guest, matched_calendar_invitee_email: contact }, text: 'Sample', timestamp: '01:10:33' },
    ],
  };

  expect(normaliseRecording(payload, [binding]).lines).toEqual([{ time: '01:10:33', text: 'Sample', speaker: guest }]);
  expect(normaliseRecording(payload, [binding, binding])).toBeNull();
  expect(normaliseRecording({ ...payload, recording_id: 10 }, [binding])).toBeNull();
  expect(normaliseRecording({ ...payload, scheduled_start_time: null }, [binding])).toBeNull();
  expect(normaliseRecording({ ...payload, transcript: payload.transcript.slice(0, 1) }, [binding])).toBeNull();
});

it('pins provider evidence to the reviewed source and rejects forged line labels', () => {
  expect(savedReview(calls[0]).suggested).toBe('Follow-up');
  expect(savedReview(calls[1]).suggested).toBe('Won');
  const call = { ...calls[0], lines: calls[0].lines.slice(0, 1) };
  expect(savedReview(call)).toBeNull();

  for (const entry of [{ line: 1, label: 'Pain' }, { line: 0, label: 'send' }, { line: 0, label: 'Pain', body: 'private' }]) {
    expect(reviewExcerpts(call, { facts: [entry] })).toBeNull();
  }

  expect(reviewExcerpts(calls[0], { facts: calls[0].lines.map(() => ({ line: 0, label: 'Won' })) })).toBeNull();
});

it('uses the common spend guard for each chunk and never lets tools supply an outcome', async () => {
  const budget = { updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }) };
  const request = vi.fn(async (_, init) => {
    const body = JSON.parse(init.body);
    const facts = JSON.parse(body.input).map((text, line) => ({ line, label: text === 'A' ? 'Won' : 'Lost' }));
    return Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ facts }) }] }],
    });
  });
  const options = { apiKey: 'mock', request, budget };
  const call = { guest: 'Private', id: 'demo', lines: Array.from({ length: 13 }, (_, i) =>
    ({ speaker: 'Private', time: '00:10', text: i ? 'A' : 'B' })) };
  const review = await classifyMeeting(call, options);

  expect(review.suggested).toBe('Unclear');
  expect(review.facts.at(-1).line).toBe(12);
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[0][1].body).not.toContain('Private');
  expect(budget.updateOne.mock.calls[1][1].$inc.committed).toBe(reserveCost);

  request.mockResolvedValueOnce(Response.json({ status: 'completed', output: [{ type: 'function_call' }] }));
  expect(await classifyMeeting(call, options)).toBeNull();
  budget.updateOne.mockResolvedValue({ modifiedCount: 0 });
  expect(await classifyExcerpts(options)(['Trigger'])).toBeNull();
  expect(request).toHaveBeenCalledTimes(3);
});

it('respects owner exclusions, locks approved evidence and separates message approval', () => {
  const board = meetingBoard();
  const act = (action) => changeMeeting(board, calls[0].id, action);
  expect(act('toggle-1')).toBe(true);
  expect(act('approveNotes')).toBe(true);
  expect(act('toggle-1')).toBe(false);
  expect(board.meetings[0].approved.quote).toBeNull();
  expect(board.meetings[0].message).toBeNull();

  const other = meetingBoard();
  const edit = (action) => changeMeeting(other, calls[0].id, action);
  expect(edit('approveNotes')).toBe(true);
  expect(edit('approveMessage')).toBe(false);
  simulate(other, 'demo-detail', 'attended');
  expect(edit('approveMessage')).toBe(true);
  expect(edit('approveMessage')).toBe(false);
  expect(other.meetings[0].messageApproval.body).not.toMatch(/£|partners|budget/i);
  expect(other.meetings[0].confirmed).toBeUndefined();
  expect(edit('send')).toBe(false);
});

it('keeps previous calls within one account and removes completed work from the inbox', () => {
  const board = meetingBoard();
  const id = calls[5].id;
  const labels = () => meetingInbox(board).filter((entry) => entry.id === id).map((entry) => entry.label);
  expect(labels()).toEqual(['Review demo notes']);
  expect(changeMeeting(board, id, 'approveNotes')).toBe(true);
  expect(labels()).toEqual(['Arrange a two-project test']);
  expect(meetingView(board, calls[6].id)).toContain('Earlier approved calls');
  expect(meetingView(board, calls[0].id)).not.toContain('Earlier approved calls');
  expect(changeMeeting(board, id, 'finish-0')).toBe(true);
  expect(labels()).toEqual([]);
});
