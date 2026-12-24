// @vitest-environment node
import { expect, it } from 'vitest';
import { projectReviewDue } from './live-sales.js';
import { allowance, applyProject, portalDraft, projectVersion, settlement } from './live-project.js';
import { depositStatus, projectRoute, paymentDraft } from '../../../apps/crm/app/client-project.js';
import { businessReport, serviceTrend } from '../../../apps/crm/app/reports/live.js';
import { day, digest } from './commercial.js';

it('plans once, tracks work and binds reviewed references to the latest demo', () => {
  const { row, act } = projectCase();
  row.project.ready = { acceptance: 'Search' };
  const fields = { days: 10, hours: 25 };
  act('plan', fields);
  expect(row.project.tasks).toHaveLength(5);
  expect(() => act('plan', fields)).toThrow();
  act('begin', { index: 0 });
  expect(() => act('begin', { index: 0 })).toThrow();
  act('demo', { title: 'MVP', build: 'one', decision: 'Review' });
  const hash = row.project.milestones[0].hash;
  expect(() => act('demo-source', { hash: 'old', recording: '123' })).toThrow();
  act('demo-source', { hash, recording: '123' });
  expect(row.project.milestones[0].recording).toBe('123');
});

it('schedules input reviews and excludes internal assignments from client reminders', async () => {
  const { row, act } = projectCase();
  const task = { index: 0, due: '2027-02-03T12:00', owner: 'William' };
  act('assign-input', task);
  expect(projectReviewDue(row.project, Date.UTC(2027, 1, 1))).toBe(false);
  expect(projectReviewDue(row.project, Date.UTC(2027, 1, 4))).toBe(true);
  const db = { collection: () => ({ findOne: async () => row }) };
  const html = await (await projectRoute({ method: 'GET' }, row._id, db, 'owner')).text();
  const reminder = html.split('Review client reminder')[1].split('</details>')[0];
  expect(reminder).not.toContain('Issue sheets');
  expect(reminder).toContain('Drawing register');
  act('waived', { index: 0, reason: 'Not applicable' });
  expect(() => act('assign-input', task)).toThrow();
});

import { clientChange, clientView, canRedeem, clientMode } from './client-area.js';
import { clientPanel } from '../../../apps/crm/app/portal/client.js';

it('requires a current grant and isolates active members, drafts and client writes', () => {
  const { row, act, now } = projectCase();
  const verified = { email: 'test@example.com', subject: 'test' };
  expect(clientMode({ VERCEL_ENV: 'production', PORTAL_LIVE: 'enabled' })).toBe(false);
  row.project.invitation = { hash: row.project.hash, expires: now + day, digest: 'grant', email: verified.email };
  expect(canRedeem(row, 'grant', verified, now)).toBe(true);
  expect(canRedeem(row, 'grant', verified, now + day)).toBe(false);
  expect(canRedeem(row, 'grant', { ...verified, email: 'other' }, now)).toBe(false);
  row.project.member = { id: 'one', hash: row.project.hash };
  expect(canRedeem(row, 'grant', verified, now)).toBe(false);
  act('portal-add', { section: 'documents', title: 'Public' });
  act('publish', { confirmed: 'yes' });
  act('portal-add', { section: 'documents', title: 'Private' });
  const view = () => clientView(row, 'one', now);
  expect(clientPanel(view())).toContain('Public');
  expect(clientPanel(view())).not.toContain('Private');
  expect(() => clientView(row, 'other', now)).toThrow();
  const fields = new URLSearchParams({ version: view().version, action: 'input', index: '0', text: '<img>' });
  row.project = clientChange(row, 'one', fields, now);
  expect(row.project.inputs[0].status).toBe('received');
  act('publish', { confirmed: 'yes' });
  expect(() => clientChange(row, 'one', fields, now)).toThrow();
  row.project.end = now;
  row.project.revokeDue = now + 90 * day;
  expect(view().documentsOnly).toBe(true);
  expect(() => clientView(row, 'one', now + 60 * day)).toThrow();
  act('withdraw', { confirmed: 'yes' });
  expect(view).toThrow();
});

export function projectCase(services) {
  const terms = {
    ...(services ? { services } : {}),
    agreement: 'one', customer: '<Company>', offer: 'detail', hourly: 5000, daily: 35000,
    monthly: 35000, setup: 275000, deposit: 137500, balance: 137500, acceptance: 'Search', response: 'One day',
  };
  const hash = digest(terms);
  const row = {
    _id: 'booking:' + '1'.repeat(32), outcome: 'client', contactId: 'person', status: 'confirmed',
    sales: { stage: 'won' }, quote: { contact: 'person', versions: [{ terms, hash }], approval: { hash } },
  };
  const now = Date.UTC(2027, 0, 31);
  const act = (action, fields = {}, at = now) => {
    row.project = applyProject(row, new URLSearchParams({ version: projectVersion(row), action, ...fields }), at);
  };

  act('start', { confirmed: 'yes' });
  return { row, act, now };
}

it('keeps portal updates separate from private notes and rejects unreviewed fields', async () => {
  const { act, row, now } = projectCase();
  const update = { section: 'inputs', title: 'Sample <script> received' };
  const version = projectVersion(row);
  act('portal-add', update);
  expect(portalDraft(row.project, now)).toEqual({
    documentsOnly: false, inputs: [{ title: update.title }], tickets: [], milestones: [], documents: [],
  });
  expect(() => act('portal-add', update)).toThrow();
  expect(() => act('portal-add', { ...update, section: 'notes' })).toThrow();
  expect(() => act('portal-add', { ...update, title: 'https://example.org' })).toThrow();
  expect(() => act('portal-add', { ...update, published: 'yes' })).toThrow();
  expect(() => act('portal-remove', { version, index: 0 })).toThrow();

  const db = { collection: () => ({ findOne: async () => row }) };
  const page = await projectRoute({ method: 'GET' }, row._id, db, 'owner');
  const html = await page.text();
  expect(html).toContain('Sample &lt;script&gt; received');
  expect(html).not.toContain('<script>');
  expect(html).toContain('Remove from preview');
  expect((await projectRoute({ method: 'GET' }, row._id, db, null)).status).toBe(404);
  act('portal-remove', { index: 0 });
  expect(portalDraft(row.project, now).inputs).toEqual([]);
});

it('limits the preview to documents after service and closes it at expiry', () => {
  const { row, act, now } = handoverCase();
  act('portal-add', { section: 'tickets', title: 'Resolved' });
  act('portal-add', { section: 'documents', title: 'Guide' });
  act('notice', { confirmed: 'yes' }, now);
  const p = row.project;
  expect(portalDraft(p, p.end)).toEqual({ documentsOnly: true, documents: [{ title: 'Guide' }] });
  expect(() => act('portal-add', { section: 'documents', title: 'Extra' }, p.end)).toThrow();
  expect(() => act('portal-remove', { index: 0 }, p.end)).toThrow();
  expect(portalDraft(p, p.revokeDue)).toBeNull();
});

it('distinguishes a matched deposit from a checklist, wrong amount, reversal or another client', () => {
  const { row } = projectCase();
  const entry = { agreement: digest('one'), stage: 'deposit', state: 'Matched', amount: 137500, quoteHash: row.project.hash };
  expect(depositStatus(row, [entry])).not.toContain('Deposit matched');
  Object.assign(row.quote, {
    id: 'one', signature: { hash: row.quote.approval.hash },
  });
  expect(depositStatus(row, [entry])).toContain('Deposit matched');

  for (const change of [{ quoteHash: 'old' }, { amount: 1 }, { agreement: digest('two') }, { state: 'Refund review' }, { stage: 'balance' }]) {
    expect(depositStatus(row, [{ ...entry, ...change }])).toContain('unconfirmed');
  }
});

it('keeps a required client decision pending across access withdrawal', () => {
  const { act, row, now } = readyCase();
  row.project.member = { id: 'one', hash: row.project.hash };
  act('release', { build: 'v1', health: 'healthy' });
  act('demo', { build: 'v1', title: 'Final', decision: 'Check' });
  const hash = row.project.milestones[0].hash;
  act('share-demo', { hash, confirmed: 'yes' });
  row.project = clientChange(row, 'one', new URLSearchParams({
    version: clientView(row, 'one', now).version, action: 'decision', index: hash, text: 'Request changes',
  }), now);
  act('withdraw', { confirmed: 'yes' });
  expect(() => act('final', { hash, evidence: 'External' })).toThrow();
  expect(row.project.decisions[0].decision.value).toBe('Request changes');
  row.project.member = { id: 'two', hash: row.project.hash };
  act('share-demo', { hash, confirmed: 'yes' });
  expect(clientView(row, 'two', now).demo.decision).toBeUndefined();
});

it('ties changes and client approval to the exact version', () => {
  const { act, row, now } = readyCase();
  row.project.member = { id: 'one', hash: row.project.hash };
  act('task', { kind: 'Change request', title: 'New report' });
  act('scope', { index: 0, hours: 2, impact: 'One day' });
  const old = digest(row.project.tasks[0].estimates[0]);
  act('scope', { index: 0, hours: 3, impact: 'Two days' });
  expect(() => act('scope-approve', { index: 0, evidence: 'ok', hash: old })).toThrow();
  act('scope-approve', { index: 0, evidence: 'ok', hash: digest(row.project.tasks[0].estimates[1]) });
  expect(row.project.tasks[0].blocking).toBe(true);
  act('done', { index: 0 });
  act('demo', { build: 'v1', title: 'MVP', decision: 'Private notes' });
  act('release', { build: 'v1', health: 'healthy' });
  const hash = row.project.milestones[0].hash;
  act('share-demo', { hash, confirmed: 'yes' });
  const view = clientView(row, 'one', now);
  expect(clientPanel(view)).not.toContain('Private notes');
  expect(() => act('final', { hash, evidence: 'ok' })).toThrow();
  row.project = clientChange(row, 'one', new URLSearchParams({
    version: view.version, action: 'decision', index: hash, text: 'Approve',
  }), now);
  act('final', { hash, evidence: 'ok' });
  expect(row.project.finalAccepted.hash).toBe(hash);
});

function readyCase(services) {
  const state = projectCase(services);
  const { act, row } = state;

  for (const index of row.project.inputs.keys()) {
    act('received', { index });
    act('approved', { index });
  }

  act('ready');
  return state;
}

it('requires three version-bound payments and tracks permission separately', () => {
  const { row, act } = handoverCase();
  row.quote.id = 'abc';
  row.quote.signature = row.quote.approval;
  const terms = row.project.terms;
  const rows = ['deposit', 'balance', 'monthly'].map((stage) => ({
    stage, agreement: digest('abc'), amount: terms[stage], state: 'Matched', quoteHash: row.project.hash,
  }));
  expect(settlement(row, { rows })).toEqual([]);
  rows[1].quoteHash = 'old';
  rows[2].state = 'Refund review';
  expect(settlement(row, { rows })).toEqual(['balance', 'monthly']);
  act('review', { notes: 'Good' });
  act('permission', { decision: 'withdrawn', reference: 'client reply' });
  expect(row.project.permissions[0].decision).toBe('withdrawn');
});

it('offers a private recovery draft only for a failed renewal on this signed revision', () => {
  const { row } = handoverCase();
  row.quote.id = 'example';
  row.quote.signature = row.quote.approval;
  const failure = { agreement: digest('example'), stage: 'monthly', state: 'Payment failed', quoteHash: row.project.hash };
  expect(paymentDraft(row, { rows: [failure] })).toContain('private draft');
  const renewal = { ...failure, state: 'Renewal review', unpaidRenewal: true };
  expect(paymentDraft(row, { rows: [renewal] })).toContain('private draft');
  expect(paymentDraft(row, { rows: [{ ...renewal, unpaidRenewal: false }] })).toBe('');
  expect(paymentDraft(row, { rows: [{ ...failure, quoteHash: 'old' }] })).toBe('');
  expect(paymentDraft(row, { rows: [failure], unmatchedReversals: 1 })).toBe('');
});

it('keeps client replies on their own ticket and reopens owner review', () => {
  const { row, act, now } = handoverCase();
  row.project.member = { id: 'one', hash: row.project.hash };
  const submit = (fields) => {
    const version = clientView(row, 'one', now).version;
    row.project = clientChange(row, 'one', new URLSearchParams({ version, ...fields }), now);
  };

  submit({ action: 'ticket', text: 'Problem' });
  act('open', { index: 0, due: '2027-02-01T12:00', tag: 'Question' });
  act('client-reply', { index: 0, message: '<img>', confirmed: 'yes' });
  expect(clientPanel(clientView(row, 'one', now))).toContain('&lt;img&gt;');
  submit({ action: 'reply', index: 0, text: 'Thank you' });
  expect(projectReviewDue(row.project, now)).toBe(true);
  row.project.member.id = 'two';
  expect(clientView(row, 'two', now).messages).toEqual([]);
  expect(() => act('client-reply', { index: 0, message: 'No', confirmed: 'yes' })).toThrow();
});

it('checks the file grant again after reading and limits document-only access', async () => {
  const { downloadPdf } = await import('./client-documents.js');
  const { createHash } = await import('node:crypto');
  const { row } = handoverCase();
  const ref = '1'.repeat(32);
  const env = { VERCEL_ENV: 'production', PORTAL_LIVE: 'enabled', PORTAL_TEST_SIGNIN: 'disabled',
    CRM_WORKSPACE_SYNC: 'true', CRM_DRIVE_ROOT: 'root', CRM_DRIVE_PARENT: 'parent' };
  const member = 'one';
  const db = { collection: () => ({ findOne: async () => row, insertOne: async () => true }) };
  const sha = createHash('sha256').update('pdf').digest('hex');
  row.quote.id = 'signed';
  Object.assign(row.project, {
    member: { id: member, hash: row.project.hash }, driveId: 'folder', driveChecked: 1,
    downloads: [{ ref, member, file: 'file', sha, size: 3 }], end: Date.now() - 1, revokeDue: Date.now() + day,
  });
  const api = async (url) => {
    const id = new URL(url).pathname.split('/').at(-1);
    return { id, parents: [{ root: 'parent', folder: 'root', file: 'folder' }[id]], trashed: false,
      name: id === 'root' ? 'CRM Client Files' : 'Client ' + digest('signed').slice(0, 24),
      permissions: [{ type: 'user', role: 'owner', emailAddress: 'hello@william-purnell.com' }],
      mimeType: id === 'file' ? 'application/pdf' : 'application/vnd.google-apps.folder', sha256Checksum: sha, size: 3 };
  };
  api.media = () => new Response('pdf').body;
  const read = () => downloadPdf(db, () => member, ref, env, async () => api);
  expect(await (await read()).text()).toBe('pdf');
  api.media = () => new Response('bad').body;
  await expect(read()).rejects.toThrow();
  api.media = () => {
    row.project.downloads = [];
    return new Response('pdf').body;
  };
  await expect(read()).rejects.toThrow();
});

it('rejects unsigned client project updates and cross-origin requests', async () => {
  const { projectRequest } = await import('../../../apps/crm/app/portal/device/handler.js');
  const origin = 'https://www.william-purnell.com';
  const post = (sender) => projectRequest(new Request(origin + '/portal/auth/start', {
    method: 'POST', headers: { origin: sender }, body: new URLSearchParams({ action: 'input' }),
  }), { auth: { session: async () => null } });
  await expect(post('https://example.org')).rejects.toThrow();
  await expect(post(origin)).rejects.toThrow();
});

function handoverCase(services) {
  const state = readyCase(services);
  const { act, row } = state;
  act('release', { build: 'v1', health: 'healthy' });
  act('demo', { build: 'v1', title: 'Review', decision: 'Accepted' });
  const hash = row.project.milestones[0].hash;
  expect(() => act('final', { hash: 'old', evidence: 'Ext' })).toThrow();
  act('final', { hash, evidence: 'Ext' });
  const fields = { training: 'Done', support: 'IT', evidence: 'REF' };
  expect(() => act('handover', fields)).toThrow();
  act('handover', { ...fields, confirmed: 'yes' });
  expect(() => act('handover', { ...fields, confirmed: 'yes' })).toThrow();
  return state;
}

it('separates recurring forecasts from payments and counts each conversion once', async () => {
  const { row, now } = handoverCase();
  row.kind = 'detail';
  row.createdAt = new Date(now);
  row.sales.history = ['Confirm attendance', 'Mark qualified', 'Mark proposed', 'Mark won', 'Mark won']
    .map((label) => ({ label }));
  const invoices = [{ amount: 24500, receipts: [{ amount: 20000 }] }];
  const db = { collection: (name) => ({
    find: () => ({ sort: () => name === 'preferences' ? { toArray: async () => invoices } : [row] }),
  }) };

  const html = await (await businessReport(db, now)).text();
  expect(html).toContain('£200.00 received · £45.00 outstanding');
  expect(html).toContain('1 booked · 1 attended · 1 qualified · 1 proposed · 1 won');
  expect(html).toContain('£350.00 per month');
  const filtered = await (await businessReport(db, now, '2026-01')).text();
  expect(filtered).not.toContain('1 booked');
  expect(filtered).toContain('£350.00 per month');
  const services = [{ start: now, fee: 35000, end: now + 32 * day }, { start: now, fee: 45000 }];
  expect(serviceTrend(services, now + 34 * day)[0]).toMatchObject({ opening: 2, churn: '50%', lostFees: 35000 });
  expect(html).toContain('Costs missing');
  expect(html).toContain('&lt;Company&gt;');
  expect(html).toContain('paid conversion are unavailable');
  row.project.end = now;
  expect(await (await businessReport(db, now)).text()).toContain('£0.00 per month');
});

it('keeps scheduled meetings private until published and hides them when they start', () => {
  const { row, act, now } = projectCase();
  row.project.member = { id: 'one', hash: row.project.hash };
  const show = (at) => clientPanel(clientView(row, 'one', at));
  const meeting = { title: 'Search demo', start: '2027-02-01T12:00' };
  expect(() => act('portal-meeting', { ...meeting, start: '2026-12-01T11:00' })).toThrow();
  expect(() => act('portal-meeting', { ...meeting, title: 'https://example.org/' })).toThrow();
  act('portal-meeting', meeting);
  expect(show(now)).not.toContain('Search demo');
  act('publish', { confirmed: 'yes' });
  expect(show(now)).toContain('Search demo');
  expect(show(now)).toContain('Welcome, &lt;Company&gt;');
  expect(show(Date.parse(meeting.start + 'Z'))).not.toContain('Search demo');
});

it('prioritises escalations while keeping the original ticket index and client visibility', async () => {
  const { row, act, now } = handoverCase();
  const db = { collection: () => ({ findOne: async () => row }) };

  for (const ref of ['First', 'Second']) {
    act('ticket', { ref, title: ref + ' question', due: '2027-02-01T13:00' });
  }

  expect(() => act('escalate', { index: 0 })).toThrow();
  act('open', { index: 1, tag: 'Question' });
  act('reply', { index: 1, reference: 'Private reference' });
  act('escalate', { index: 1 });
  expect(projectReviewDue({ tickets: [row.project.tickets[1]] }, now)).toBe(true);
  const html = await (await projectRoute({ method: 'GET' }, row._id, db, 'owner')).text();
  expect(html.indexOf('Second question')).toBeLessThan(html.indexOf('First question'));
  expect(html.split('Second question')[1].split('First question')[0]).toContain('name="index" value="1"');
  act('deescalate', { index: 1 });
  expect(projectReviewDue({ tickets: [row.project.tickets[1]] }, now)).toBe(false);
  act('resolve', { index: 1, notes: 'Resolved' });
  expect(() => act('escalate', { index: 1 })).toThrow();
});

it('reviews support tags, blocks overages and respects the month-end notice boundary', () => {
  const { row, act, now } = handoverCase();
  const ticket = { ref: 'one', title: 'Bug with search', due: '2027-02-01T13:00' };
  act('ticket', ticket);
  expect(row.project.tickets[0].tag).toBe('Defect');
  expect(() => act('ticket', ticket)).toThrow();
  act('open', { index: 0, tag: 'Defect' });
  act('resolve', { index: 0, notes: 'Tested' });
  act('minutes', { ref: 'A', minutes: 120 });
  expect(() => act('minutes', { ref: 'B', minutes: 1 })).toThrow();
  act('notice', { confirmed: 'yes' });
  expect(row.project.end).toBe(now + 28 * day);
  expect(() => act('minutes', { ref: 'C', minutes: 1 }, row.project.end)).toThrow();
  act('exit', { evidence: 'Checked' }, row.project.end);
  expect(() => act('revoke', { evidence: 'Checked' }, row.project.end)).toThrow();
  act('revoke', { evidence: 'Checked' }, row.project.end + 60 * day);
});

it('keeps each contracted service separate and resets its minutes each billing month', () => {
  const { row, act, now } = handoverCase([
    { id: 'issue', name: 'Issue-sheet processing', minutes: 90 },
    { id: 'custom1', name: 'Data checks', minutes: 30 },
  ]);
  act('minutes', { ref: 'A', service: 'issue', minutes: 75 });
  expect(allowance(row.project, now).remaining).toBe(45);
  expect(allowance(row.project, now, 'custom1').remaining).toBe(30);
  expect(() => act('minutes', { ref: 'B', service: 'issue', minutes: 16 })).toThrow();
  act('estimate', { ref: 'B', service: 'issue', minutes: 45 });
  expect(row.project.extra.price).toBe(2500);
  act('authorise', { evidence: 'signed' });
  expect(allowance(row.project, now, 'issue').remaining).toBe(0);
  expect(allowance(row.project, now + 32 * day, 'issue').remaining).toBe(90);

  const standard = handoverCase([]);
  expect(allowance(standard.row.project, now).remaining).toBe(0);
  expect(() => standard.act('minutes', { ref: 'C', service: 'issue', minutes: 1 })).toThrow();
});

it('requires an agreed clock and reserves excess only after approval in the same cycle', () => {
  const { row, act, now } = handoverCase();
  const ticket = { ref: 'id', title: 'Issue sheet' };
  expect(() => act('ticket', ticket)).toThrow();
  act('response-hours', { hours: 12 });
  act('ticket', ticket);
  expect(row.project.tickets[0].due).toBe(now + day / 2);
  act('open', { tag: 'Issue sheet', index: 0 });
  act('reply', { index: 0, reference: 'reply' });
  act('minutes', { ref: 'A', minutes: 85 });
  act('estimate', { ref: 'B', minutes: 65 });
  expect(row.project.extra.price).toBe(2500);
  expect(() => act('authorise', { evidence: 'Q' }, now + 32 * day)).toThrow();
  act('authorise', { evidence: 'Q' });
  expect(row.project.usage[1].included).toBe(35);
  act('update-status', { index: 1, status: 'failed', reference: 'v2' });
  act('update-status', { index: 1, status: 'reverted', reference: 'v1' });
  expect(row.project.usage[1].history).toHaveLength(2);
});

it('records a checked handover without fabricating a provider subscription', () => {
  const { row, now } = handoverCase();
  expect(row.project.reviewDue).toBe(now + 30 * day);
  expect(row.project.subscription).toBeUndefined();
});

it('tracks work, deployment history and costs without double counting', () => {
  const { act, row } = readyCase();
  act('task', { title: 'Test', kind: 'Build' });
  act('done', { index: 0 });
  act('release', { build: 'one', health: 'healthy' });
  act('release', { build: 'two', health: 'down' });
  expect(row.project.deployment.rollback).toBe('one');
  const entry = { value: '1.5', kind: 'hours', date: '2027-01-30', ref: 'Build' };
  act('cost', entry);
  expect(row.project.costs[0].amount).toBe(7500);
  expect(() => act('cost', entry)).toThrow();
});

it('locks readiness until inputs are reviewed and never grants portal membership', () => {
  const { row, act } = projectCase();
  expect(() => act('ready')).toThrow();
  const version = projectVersion(row);
  act('received', { index: 0 });
  expect(() => act('approved', { index: 0, version })).toThrow();
  act('rejected', { index: 0, reason: 'Incomplete' });
  expect(() => act('waived', { index: 0 })).toThrow();
  expect(row.project.member).toBeUndefined();
  const ready = readyCase();
  expect(ready.row.project.ready.target).toBe(ready.now + 42 * day);
  row.quote.hold = true;
  expect(() => act('received', { index: 0 })).toThrow();
});
