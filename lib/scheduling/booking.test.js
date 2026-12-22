// @vitest-environment node
import { MongoClient } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { availableTimes, day, duration, hour, minute } from './times';
import { manageToken, preparationAccess, readGuest, verifyToken } from './security';
import { preparationLines, sendPreparation } from './preparation';
import { sendEmail } from '@/lib/mailgun';
import { owner } from './google';
import { claim, dueJobs, initialise, lookup, reserve, reserved, retry, throttle } from './store';
import { nextMessage, processCall } from './worker';
import { calendar } from './google';

vi.mock('@/lib/mailgun', () => ({ sendEmail: vi.fn() }));

let cluster;
let client;
let db;

const id = '1'.repeat(32);
const guest = { email: 'test@example.com', zone: 'Europe/London', name: 'Test', company: '', topic: 'Search' };
const start = availableTimes(Date.now() + day)[0];
const booking = { action: 'create', id, start, guest, kind: 'audit' };
const deliver = vi.fn();

function event(time) {
  return {
    id,
    extendedProperties: { private: { websiteCall: id } },
    attendees: [{ email: guest.email }],
    start: { dateTime: new Date(time).toISOString() },
    end: { dateTime: new Date(time + duration).toISOString() },
    hangoutLink: 'https://meet.google.com/abc-test-def',
  };
}

function provider() {
  let current = null;

  return {
    get: vi.fn(async () => current),
    busy: vi.fn(async () => []),
    write: vi.fn(async (call) => {
      current = event(Number(call.starts_at));

      return current;
    }),
    cancel: vi.fn(async () => {
      current = null;
    }),
  };
}

beforeAll(async () => {
  vi.stubEnv('BOOKING_SECRET', 's'.repeat(32));
  cluster = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  client = await MongoClient.connect(cluster.getUri());
  db = await initialise(client.db('booking_test'));
}, 240000);

beforeEach(async () => {
  sendEmail.mockReset();
  deliver.mockReset();
  await db.collection('discovery_calls').deleteMany({});
  await db.collection('discovery_limits').deleteMany({});
});

afterAll(async () => {
  await client?.close();
  await cluster?.stop();
  vi.unstubAllEnvs();
});

it('delivers the guest confirmation as William with both versions and replies to the owner', async () => {
  await reserve(db, { ...booking, kind: 'detail' });
  const result = await processCall(db, provider(), id);

  expect(result.sent).toContain('confirm');
  expect(sendEmail).toHaveBeenCalledWith(
    guest.email,
    expect.stringContaining('drawing search demo'),
    expect.stringContaining('Hi Test,'),
    expect.stringContaining('<!doctype html>'),
    owner,
    'William Purnell <support@mg.william-purnell.com>',
  );
});

it('sends one private drawing briefing with a scoped token and no answers in MongoDB', async () => {
  await reserve(db, { ...booking, kind: 'detail' });
  const call = await processCall(db, provider(), id, deliver);
  const { preparationToken } = preparationAccess(call);
  expect(verifyToken(preparationToken, 'prepare')).toEqual({ id, revision: 1 });
  expect(() => verifyToken(preparationToken)).toThrow();
  expect(() => verifyToken(manageToken(call), 'prepare')).toThrow();

  const answers = {
    folders: ['Client', 'Job'],
    file: ['Drawing number', 'Drawing name'],
    sources: [
      { field: 'Job', locations: ['Issue sheet', 'Other'], other: 'Job database' },
      { field: 'Drawing name', locations: ['Drawing title block'] },
    ],
    descriptions: ['Issue sheet', 'Other'],
    descriptionOther: 'Project notes',
    searches: '100', minutes: '14', target: '4', rate: '45', format: 'Scanned PDF or image',
  };
  const submit = () => sendPreparation(db, id, 1, answers);
  const results = await Promise.allSettled([submit(), submit()]);
  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  expect(sendEmail).toHaveBeenCalledTimes(1);
  const [to, subject, body] = sendEmail.mock.calls[0];
  expect(to).toBe(owner);
  expect(subject).toContain('Drawing search call');
  expect(body).toContain('766.7 hours/year (£34,500)');
  expect(body).toContain('Example path: Client / Job / Drawing number - Drawing name');
  expect(body).toContain('Job · sources: Issue sheet, Other (Job database)');
  expect(body).toContain('Drawing name · sources: Drawing title block');
  expect(body).toContain('Descriptive words: Issue sheet, Other (Project notes)');
  expect(body).toContain('Compare one issue sheet entry');
  expect(body).toContain('text recognition');
  expect(body).not.toContain(preparationToken);

  const updated = await lookup(db, id);
  expect(updated.state).toBe('confirmed');
  expect(preparationAccess(updated)).toEqual({});
  expect(JSON.stringify(updated)).not.toContain('Job database');
});

it.each(['general', 'audit'])('sends a private %s briefing only for its own active appointment', async (kind) => {
  await reserve(db, { ...booking, kind });
  const call = await processCall(db, provider(), id, deliver);
  const access = verifyToken(preparationAccess(call).preparationToken, 'prepare');
  const answers = {
    kind,
    steps: kind === 'audit' ? ['Issuing drawing sets', 'Checking revisions'] : ['Email arrives', 'Update CRM'],
    tools: ['Excel'],
    ...(kind === 'audit' ? { hours: '10', target: '2', size: '2–9' } : { frequency: '12', minutes: '50', target: '10', industry: 'Retail' }),
    rate: '40', funding: 'Need a business case', timing: 'Within 3 months',
  };
  const submit = (data) => sendPreparation(db, access.id, access.revision, data);
  await expect(submit({ kind: kind === 'audit' ? 'general' : 'audit', steps: ['Example'] })).rejects.toMatchObject({ status: 409 });
  expect(sendEmail).not.toHaveBeenCalled();
  await submit(answers);
  await expect(submit(answers)).rejects.toMatchObject({ status: 409 });

  expect(sendEmail).toHaveBeenCalledTimes(1);
  const [recipient, subject, body] = sendEmail.mock.calls[0];
  expect(recipient).toBe(owner);
  expect(subject).toContain(kind === 'audit' ? 'Architecture audit' : 'Automation discovery');
  expect(body).toContain(answers.steps.join(kind === 'audit' ? ' > ' : ' → '));
  expect(body).toContain('460 hours/year (£18,400)');
  expect(body).toContain('92 hours/year (£3,680)');
  expect(body).toContain(kind === 'audit' ? 'issue sheet' : 'CRM record');
  expect(body).toContain('Within 3 months · Need a business case');
  expect(body).not.toContain(preparationAccess(call).preparationToken);
  expect(JSON.stringify(await lookup(db, id))).not.toContain(answers.steps[0]);
});

it('accepts a single step, preserves repeated steps and rejects malformed questionnaire answers', () => {
  const partial = preparationLines({ kind: 'general', steps: ['Check', 'Sign', 'Check'] }).join(' ');
  expect(partial).toContain('Check → Sign → Check');
  expect(partial).not.toContain('£');
  expect(preparationLines({ kind: 'audit', steps: ['Checking revisions'] }).join(' ')).toContain('mismatched revisions');

  for (const invalid of [
    { kind: 'unknown' }, { kind: 'audit', steps: ['Same', 'Same'] }, { kind: 'general', steps: ['Bad\nstep'] },
    { kind: 'audit', hours: '1', target: '2' }, { kind: 'general', frequency: '-1' },
    { kind: 'general', tools: ['invalid'] }, { kind: 'audit', steps: [] },
  ]) {
    expect(() => preparationLines(invalid)).toThrow();
  }
});

it('rejects stale, cancelled and unrelated calls and permits retry after mail failure', async () => {
  const answers = { folders: ['Job'], file: ['Drawing.pdf'] };
  await reserve(db, booking);
  const call = await processCall(db, provider(), id, deliver);
  expect(preparationAccess(call).preparationToken).toBeTruthy();
  await expect(sendPreparation(db, id, 1, answers)).rejects.toMatchObject({ status: 409 });

  const calls = db.collection('discovery_calls');
  await calls.updateOne({ _id: id }, { $set: { kind: 'detail', revision: 2 } });
  await expect(sendPreparation(db, id, 1, answers)).rejects.toMatchObject({ status: 409 });
  expect(sendEmail).not.toHaveBeenCalled();

  sendEmail.mockRejectedValueOnce(new Error('Unavailable'));
  await expect(sendPreparation(db, id, 2, answers)).rejects.toMatchObject({ status: 503 });
  await sendPreparation(db, id, 2, answers);
  expect(sendEmail).toHaveBeenCalledTimes(2);

  await calls.updateOne({ _id: id }, { $set: { state: 'cancelled', preparationSent: false } });
  await expect(sendPreparation(db, id, 2, answers)).rejects.toMatchObject({ status: 409 });
});

it('distinguishes code-only archives from unknown descriptions and accepts partial paths', () => {
  const lines = preparationLines({ file: ['A-502.pdf'], descriptions: ['Nowhere – just codes'] }).join(' ');
  expect(lines).toContain('Filename: A-502.pdf');
  expect(lines).toContain('manual labels');
  expect(preparationLines({ folders: ['Job'] }).join(' ')).toContain('Check where descriptions');
  expect(() => preparationLines({ descriptions: ['Nowhere – just codes', 'Folder name'] })).toThrow();
  expect(() => preparationLines({ descriptions: ['unknown'] })).toThrow();
  expect(() => preparationLines({ file: ['x\ny'] })).toThrow();
  expect(() => preparationLines({ folders: ['A'], sources: [{ field: 'B', locations: ['Issue sheet'] }] })).toThrow();
  expect(() => preparationLines({ descriptions: ['Other'], descriptionOther: 'x\ny' })).toThrow();
});

it('accepts partial estimates without inventing rates and rejects invalid answers', () => {
  const lines = preparationLines({ searches: '6', minutes: '10', target: '5' }).join(' ');
  expect(lines).toContain('23 hours/year');
  expect(lines).not.toContain('£');

  for (const invalid of [{}, { folders: ['x\ny'] }, { file: ['A/B'] }, { budget: 'bad' }, { minutes: '-1' }, { rate: '10001' }]) {
    expect(() => preparationLines(invalid)).toThrow();
  }
});

it('offers back-to-back half-hour calls through 18:30 in December', () => {
  const now = Date.UTC(2026, 11, 14, 8);
  const first = Date.UTC(2026, 11, 15, 9);
  const slots = availableTimes(now, [[first - hour, first], [first + duration, first + hour]]);

  expect(slots.slice(0, 2)).toEqual([first, first + hour]);
  expect(slots).toContain(first + 9 * hour + duration);
  expect(slots).not.toContain(first + 10 * hour);
});

it('changes only the booking window at midnight London time on 1 January 2027', () => {
  const midnight = Date.UTC(2027, 0, 1);
  const monday = Date.UTC(2027, 0, 4, 9);
  const before = availableTimes(midnight - 1);
  const after = availableTimes(midnight);

  expect(before).toContain(monday + 7 * day);
  expect(availableTimes(Date.UTC(2026, 11, 7, 9))).not.toContain(monday);
  expect(before.filter((slot) => slot <= midnight + 7 * day)).toEqual(after);
  expect(after).toContain(monday + duration);
  expect(after).toContain(monday + 9 * hour + duration);
  expect(after.every((slot) => slot <= midnight + 7 * day)).toBe(true);
  expect(availableTimes(monday).at(-1)).toBe(monday + 7 * day);
  expect(availableTimes(monday - 1)).not.toContain(monday + 7 * day);
});

it('offers weekday half-hours from 09:00 to 18:30 London time across daylight saving', () => {
  const now = Date.parse('2027-03-25T08:00:00Z');
  const fri = Date.parse('2027-03-26T09:00:00Z');
  const mon = Date.parse('2027-03-29T08:00:00Z');
  const slots = availableTimes(now);

  const workday = (first) => Array.from({ length: 20 }, (_, index) => first + index * 30 * minute);

  expect(slots.slice(0, 40)).toEqual([...workday(fri), ...workday(mon)]);
  expect(slots[40]).toBe(mon + day);
  expect(availableTimes(fri - day + 1)[0]).toBe(fri + 30 * minute);
  expect(availableTimes(now, [], slots.slice(0, 4))[0]).toBe(mon);
  expect(availableTimes(now, [], slots.slice(0, 4), fri)).toContain(fri + 4 * hour);
});

it('excludes partial overlaps and reservations but allows back-to-back calls', () => {
  const fri = Date.parse('2027-03-26T09:00:00Z');
  const busy = [[fri + 75 * minute, fri + 105 * minute]];
  const slots = availableTimes(fri - day, busy, [fri + 150 * minute]);

  expect(slots.slice(0, 4)).toEqual([fri, fri + duration, fri + 2 * hour, fri + 3 * hour]);
  expect(availableTimes(fri - day, [[fri + duration, fri + hour]]).slice(0, 2)).toEqual([fri, fri + hour]);
  expect(availableTimes(fri - day, [[fri, fri + day]])[0]).toBeGreaterThan(fri + day);
});

it('validates guest details, tampering and expired links', () => {
  expect(readGuest({ ...guest, kind: 'audit', requestId: id })).toEqual(guest);
  expect(() => readGuest({ ...guest, kind: 'audit', requestId: id, email: 'a@x.co,b@x.co' })).toThrow();
  const token = manageToken({ id, revision: 1, starts_at: new Date(start) });

  expect(verifyToken(token)).toEqual({ id, revision: 1 });
  expect(() => verifyToken(token.replace('.1.', '.2.'))).toThrow();
  expect(() => verifyToken(manageToken({ id, revision: 1, starts_at: new Date(0) }))).toThrow();
});

it('serialises reservations, rejects collisions and enforces shared throttling', async () => {
  await reserve(db, booking);
  await reserve(db, booking);
  await expect(reserve(db, { ...booking, id: '2'.repeat(32) })).rejects.toMatchObject({ status: 409 });
  expect(await reserved(db)).toEqual([start]);
  await throttle(db, 'client', 1);
  await expect(throttle(db, 'client', 1)).rejects.toMatchObject({ status: 429 });
  expect(await claim(db, id)).toBeTruthy();
  expect(await claim(db, id)).toBeUndefined();
});

it('allows only one concurrent reservation and enforces the daily cap across services', async () => {
  const [first, ...others] = availableTimes(Date.now() + day);
  const attempts = await Promise.allSettled(['1', '2'].map((key) =>
    reserve(db, { ...booking, id: key.repeat(32), start: first }),
  ));

  expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
  expect(attempts.find((attempt) => attempt.status === 'rejected').reason.status).toBe(409);

  const nextDay = others.find((time) => Math.floor(time / day) > Math.floor(first / day));
  const times = others.filter((time) => Math.floor(time / day) === Math.floor(nextDay / day));
  const results = await Promise.allSettled(times.slice(0, 5).map((time, index) =>
    reserve(db, { ...booking, id: String(index + 3).repeat(32), start: time, kind: index % 2 ? 'detail' : 'general' }),
  ));

  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(4);
  expect(results.find((result) => result.status === 'rejected').reason.status).toBe(409);
});

it('prevents an expired worker from releasing a newer claim', async () => {
  await reserve(db, booking);
  expect((await dueJobs(db)).map((job) => job.id)).toEqual([id]);
  const original = await claim(db, id);
  await db.collection('discovery_calls').updateOne({ _id: id }, { $set: { lease_until: new Date(0) } });
  const newer = await claim(db, id);

  await retry(db, original);
  expect((await lookup(db, id)).lease_id).toBe(newer.lease_id);
  expect(await dueJobs(db)).toEqual([]);
});

it('books, updates and cancels once, preserving both slots during a move', async () => {
  const google = provider();
  await reserve(db, booking);
  const created = await processCall(db, google, id, deliver);

  expect(created.state).toBe('confirmed');
  expect(created.sent).toEqual(['confirm']);
  expect(nextMessage(created, Date.now()).at).toBe(start - day);
  expect(nextMessage({ ...created, sent: ['confirm', 'day'] }, Date.now()).at).toBe(start - hour);
  await processCall(db, google, id, deliver);
  expect(deliver).toHaveBeenCalledTimes(1);
  const target = availableTimes(Date.now() + day)[1];

  await reserve(db, { action: 'move', id, revision: 1, start: target });
  expect(await reserved(db)).toEqual([target, start]);
  const moved = await processCall(db, google, id, deliver);

  expect(moved.revision).toBe(2);
  expect(await reserved(db)).toEqual([target]);
  await expect(reserve(db, { action: 'cancel', id, revision: 1 })).rejects.toMatchObject({ status: 409 });
  await reserve(db, { action: 'cancel', id, revision: 2 });
  const cancelled = await processCall(db, google, id, deliver);

  expect(cancelled.state).toBe('cancelled');
  expect(cancelled.due_at).toBeNull();
  expect(await reserved(db)).toEqual([]);
  expect(deliver.mock.calls.map((args) => args[1])).toEqual(['confirm', 'confirm', 'cancel']);
});

it('fails closed on a late calendar conflict', async () => {
  const google = provider();
  google.busy.mockResolvedValue([[start, start + hour]]);
  await reserve(db, booking);
  expect((await processCall(db, google, id, deliver)).state).toBe('failed');
  expect(google.write).not.toHaveBeenCalled();
  expect(deliver).not.toHaveBeenCalled();
});

it('sends each due reminder once and skips a calendar event that was changed elsewhere', async () => {
  const google = provider();
  await reserve(db, booking);
  await processCall(db, google, id, deliver);
  const original = Date.now();
  const clock = vi.spyOn(Date, 'now');

  try {
    for (const remaining of [day, day - minute, hour, hour - minute]) {
      clock.mockReturnValue(original + (start - original) - remaining);
      await db.collection('discovery_calls').updateOne({ _id: id }, { $set: { due_at: new Date() } });
      await processCall(db, google, id, deliver);
    }

    expect(deliver.mock.calls.map((args) => args[1])).toEqual(['confirm', 'day', 'hour']);
    google.get.mockResolvedValue(event(start + hour));
    await db.collection('discovery_calls').updateOne({ _id: id }, { $set: { due_at: new Date() } });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await processCall(db, google, id, deliver);
    log.mockRestore();
    expect(result.state).toBe('review');
    expect(deliver).toHaveBeenCalledTimes(3);
  } finally {
    clock.mockRestore();
  }
});

it('recovers an ambiguous Google write and retries mail without creating another event', async () => {
  const google = provider();
  google.write.mockImplementationOnce(async () => {
    google.get.mockResolvedValue(event(start));
    throw new Error('timeout');
  });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  await reserve(db, booking);
  await processCall(db, google, id, deliver);
  expect((await lookup(db, id)).state).toBe('creating');
  await db.collection('discovery_calls').updateOne({ _id: id }, { $set: { due_at: new Date() } });
  deliver.mockRejectedValueOnce(new Error('mail'));
  await processCall(db, google, id, deliver);
  expect((await lookup(db, id)).state).toBe('confirmed');
  await db.collection('discovery_calls').updateOne({ _id: id }, { $set: { due_at: new Date() } });
  await processCall(db, google, id, deliver);
  expect(google.write).toHaveBeenCalledTimes(1);
  expect(deliver).toHaveBeenCalledTimes(2);
  log.mockRestore();
});

it('keeps private bookings silent and separates owner answers from guest and management access', async () => {
  const google = provider();
  const privateCall = { ...booking, quiet: true, questions: 'owner' };
  await reserve(db, privateCall);
  await expect(reserve(db, booking)).rejects.toMatchObject({ status: 409 });

  const call = await processCall(db, google, id, deliver);
  expect(call.state).toBe('confirmed');
  expect(call.due_at).toBeNull();
  expect(preparationAccess(call)).toEqual({});
  const { preparationToken } = preparationAccess(call, true);

  expect(verifyToken(preparationToken, 'owner-prepare')).toEqual({ id, revision: 1 });
  expect(() => verifyToken(preparationToken, 'prepare')).toThrow();
  expect(() => verifyToken(preparationToken)).toThrow();

  const answers = { kind: 'audit', steps: ['Issuing drawing sets'] };
  await expect(sendPreparation(db, id, 1, answers)).rejects.toMatchObject({ status: 409 });
  await sendPreparation(db, id, 1, answers, true);
  await expect(sendPreparation(db, id, 1, answers, true)).rejects.toMatchObject({ status: 409 });
  expect(sendEmail).toHaveBeenCalledTimes(1);
  expect(sendEmail.mock.calls[0][0]).toBe(owner);

  google.get.mockResolvedValue({ ...event(start), attendees: [] });
  await reserve(db, { action: 'cancel', id, revision: 1 });
  expect((await processCall(db, google, id, deliver)).state).toBe('cancelled');
  expect(google.cancel).toHaveBeenCalledWith(expect.anything(), true);
  expect(deliver).not.toHaveBeenCalled();
});

it('requests Meet and guest notifications, and fails closed on free/busy errors', async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ access_token: 'mock' }))
    .mockResolvedValueOnce(Response.json(event(start)))
    .mockResolvedValueOnce(Response.json(event(start)))
    .mockResolvedValueOnce(Response.json({ calendars: {} }));
  vi.stubGlobal('fetch', fetcher);

  try {
    const google = await calendar();
    await google.write({ ...booking, starts_at: new Date(start) });
    const [url, request] = fetcher.mock.calls[1];

    expect(url).toContain('conferenceDataVersion=1&sendUpdates=all');
    expect(JSON.parse(request.body).conferenceData.createRequest.requestId).toBe(id);
    await google.write({ ...booking, quiet: true, starts_at: new Date(start) });
    expect(fetcher.mock.calls[2][0]).toContain('sendUpdates=none');
    expect(JSON.parse(fetcher.mock.calls[2][1].body)).not.toHaveProperty('attendees');
    await expect(google.busy()).rejects.toThrow();
  } finally {
    vi.unstubAllGlobals();
  }
});
