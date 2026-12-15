// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { MongoClient } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { pipelineExamples, sampleReply, simulate } from '../../../apps/crm/preview/pipeline.js';
import { pipelineStore } from '../../../apps/crm/preview/pipeline-store.js';
import { ownerRoutes } from '../../../apps/crm/app/workspace.js';
import { actions, applyAction, day, inbox, linkReply, pending } from './tasks.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('waits for owner confirmation and records each distinct draft decision without sending', () => {
  const { leads: [lead], now } = pipelineExamples();
  const outbound = vi.fn();
  vi.stubGlobal('fetch', outbound);

  expect(lead.draft).toBeNull();
  expect(() => applyAction(lead, 'missed', lead.start)).toThrow();
  expect(() => applyAction(lead, 'won', now)).toThrow();
  expect(inbox(lead, now)).toContain('Overdue · Confirm attendance');
  applyAction(lead, 'missed', now);
  expect(lead.draft.body).toContain('another slot');
  expect(pending(lead).map((entry) => (entry.due - now) / day)).toEqual([2, 7, 14, 60]);
  expect(() => applyAction(lead, 'missed', now)).toThrow();
  applyAction(lead, 'approve', now);
  expect(() => applyAction(lead, 'approve', now)).toThrow();
  applyAction(lead, 'archive', now);
  expect(() => applyAction(lead, 'follow', now)).toThrow();
  applyAction(lead, 'follow', now + 2 * day);
  expect(lead.draft).toMatchObject({ id: 2, approved: false });
  expect(lead.approvals).toHaveLength(1);
  expect(lead.approvals[0]).toMatchObject({ id: 1, owner: 'William Purnell', at: now });
  expect(lead.history.map((item) => item.label)).toContain('Approved · draft 1');
  expect(outbound).not.toHaveBeenCalled();
});

it('consolidates overdue checkpoints into one draft and keeps future reviews', () => {
  const { leads: [, , lead], now } = pipelineExamples();
  const late = now + 15 * day;
  const reviews = pending(lead);

  applyAction(lead, 'follow', late);
  expect(pending(lead).map((item) => item.label)).toEqual(['Dormant review · day 60']);
  expect(lead.draft.approved).toBe(false);
  expect(reviews.map((item) => item.state)).toEqual(['completed', 'cancelled', 'cancelled', 'scheduled']);
});

it('moves through attendance and a proposal and stops tasks on a win', () => {
  const { leads: [lead], now } = pipelineExamples();

  for (const action of ['attended', 'qualified', 'proposed', 'won']) {
    applyAction(lead, action, now);
    expect(lead.stage).toBe(action);
  }

  expect(pending(lead)).toEqual([]);
  expect(actions(lead, now)).not.toHaveProperty('follow');
});

it.each(['rebook', 'optout', 'lost', 'reply', 'failure', 'dormant'])('withdraws approved work on %s', (action) => {
  const board = pipelineExamples();
  const lead = board.leads[1];
  const old = pending(lead);

  applyAction(lead, 'approve', board.now);
  expect(simulate(board, lead.id, action)).toBe(true);
  expect(lead.draft).toBeNull();
  expect(old.every((task) => task.state === 'cancelled')).toBe(true);

  if (action === 'rebook') {
    expect(pending(lead).map((task) => task.kind)).toEqual(['attendance']);
    expect(actions(lead, board.now)).not.toHaveProperty('missed');
  } else if (action === 'failure') {
    expect(inbox(lead, board.now)).toContain('Review failed correspondence');
  } else if (action === 'dormant') {
    expect(pending(lead)[0].due).toBe(board.now + 60 * day);
    applyAction(lead, 'rebook', board.now);
    expect(lead.stage).toBe('booked');
  } else if (action === 'optout') {
    expect(linkReply(lead, sampleReply(lead), board.now)).toBe(false);
    expect(actions(lead, board.now)).toEqual({});
  }
});

it('suppresses stale reviews on a verified reply and deduplicates message IDs', () => {
  const { leads: [, , lead], now } = pipelineExamples();
  const message = { ...sampleReply(lead), body: 'PRIVATE COMMAND' };

  expect(linkReply(lead, message, now)).toBe(true);
  expect(linkReply(lead, message, now + day)).toBe(false);
  expect(lead.history.filter((entry) => entry.label === 'Verified reply linked')).toHaveLength(1);
  expect(pending(lead).map((entry) => entry.label)).toEqual(['Review reply']);
  expect(lead.lastActivity).toBe(now);
  expect(JSON.stringify(lead)).not.toContain('PRIVATE');
});

it('holds ambiguous or unverified correspondence and never follows an arbitrary thread', () => {
  for (const invalid of [{ contacts: ['other'] }, { contacts: ['one', 'two'] }, { approved: false },
    { verified: false }, { thread: 'different' }, { mailbox: 'wrong@example.com' }]) {
    const { leads: [, lead], now } = pipelineExamples();
    const message = { ...sampleReply(lead), ...invalid };

    expect(linkReply(lead, message, now)).toBe(false);
    expect(lead.thread).toBeNull();
    expect(lead.draft).toBeNull();
    expect(actions(lead, now)).not.toHaveProperty('approve');
    applyAction(lead, 'resolve', now);
    expect(linkReply(lead, message, now)).toBe(false);
    expect(lead.issue).toBeNull();
  }
});

it('records snoozes, completion and cancellation without extending prospect activity', () => {
  const { leads: [, , lead], now } = pipelineExamples();
  const before = lead.lastActivity;
  const task = pending(lead)[0];
  const due = task.due;

  applyAction(lead, 'snooze', now);
  expect(task).toMatchObject({ state: 'snoozed', due: due + day });
  applyAction(lead, 'complete', now);
  expect(task.state).toBe('completed');
  applyAction(lead, 'cancel', now);
  expect(lead.tasks.some((item) => item.state === 'cancelled')).toBe(true);
  expect(lead.lastActivity).toBe(before);
});

it('rejects stale, duplicated and unknown edits using isolated MongoDB', async () => {
  const cluster = await MongoMemoryReplSet.create({ replSet: { count: 1, ip: '127.0.0.1' } });
  const client = await MongoClient.connect(cluster.getUri());

  try {
    await expect(pipelineStore(client.db('other'))).rejects.toThrow();
    const store = await pipelineStore(client.db('crm_research_synthetic'));
    const edit = (action) => store.change('demo-detail', new URLSearchParams({ revision: '1', action }));

    expect(await edit('send')).toBe(400);
    expect((await Promise.all([edit('attended'), edit('missed')])).sort()).toEqual([303, 409]);
    expect(await edit('reset')).toBe(409);
    expect((await store.read()).revision).toBe(2);
  } finally {
    await client.close();
    await cluster.stop();
  }
}, 120000);

it('only allows authenticated read-only fictional views in demo mode', async () => {
  const auth = { resolveOwner: vi.fn().mockResolvedValueOnce(null).mockResolvedValue('owner') };
  const connect = vi.fn();
  const handle = ownerRoutes(auth, connect, false, true);
  const origin = 'https://www.william-purnell.com';
  const url = 'https://william-purnell-crm.vercel.app/?pipeline=demo-audit&host=www.william-purnell.com';

  expect(await (await handle(new Request(url))).text()).not.toContain('Sam Reed');
  const page = await handle(new Request(url));
  const html = await page.text();

  expect(page.headers.get('cache-control')).toContain('no-store');
  expect(html).toContain('Sam Reed');
  expect(html).toContain('Awaiting your approval');
  expect(html).not.toContain('Approve draft only');
  expect(html.match(/<form/g)).toHaveLength(1);
  expect((await handle(new Request(url + '&pipeline=demo-detail'))).status).toBe(404);
  expect((await handle(new Request(url + '&research=demo-detail'))).status).toBe(404);
  expect((await handle(new Request(url.replace('demo-audit', 'real')))).status).toBe(404);
  expect((await handle(new Request(url, { method: 'POST', headers: { origin } }))).status).toBe(404);
  expect((await ownerRoutes(auth, connect)(new Request(url))).status).toBe(404);
  expect(connect).not.toHaveBeenCalled();
});
