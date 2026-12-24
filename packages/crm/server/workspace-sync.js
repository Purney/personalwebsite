import { protectTicket } from './private-fields.js';
import { randomBytes } from 'node:crypto';
import { check, digest } from './commercial.js';
import { restricted } from './files.js';
import { projectTerms } from './live-project.js';
import { liveConfigured, liveReport } from './stripe-live.js';
import { supportTag } from './usage.js';

const owner = 'hello@william-purnell.com';
const folderType = 'application/vnd.google-apps.folder';
const gmail = 'https://gmail.googleapis.com/gmail/v1/users/me';
const files = 'https://www.googleapis.com/drive/v3/files';
const safeId = /^[a-zA-Z0-9_-]{1,180}$/;

export async function googleSession(env, transport = fetch) {
  check(env.VERCEL_ENV === 'production' && env.CRM_WORKSPACE_GOOGLE_ID &&
    env.CRM_WORKSPACE_GOOGLE_SECRET && env.CRM_WORKSPACE_GOOGLE_REFRESH);
  const response = await transport('https://oauth2.googleapis.com/token', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({
      client_id: env.CRM_WORKSPACE_GOOGLE_ID, client_secret: env.CRM_WORKSPACE_GOOGLE_SECRET,
      refresh_token: env.CRM_WORKSPACE_GOOGLE_REFRESH, grant_type: 'refresh_token',
    }),
  });
  check(response.ok);
  const token = await response.json();
  const expected = ['drive.file', 'gmail.metadata'].map((item) => 'https://www.googleapis.com/auth/' + item);
  check(token.access_token && token.scope?.split(' ').sort().join(' ') === expected.join(' '));

  const api = async (url, data) => {
    check(url.startsWith(gmail + '/') || url.startsWith(files + '/') || url === files);
    check(!data || url === files);
    const result = await transport(url, {
      method: data ? 'POST' : 'GET', headers: {
        Authorization: 'Bearer ' + token.access_token, 'Content-Type': 'application/json',
      },
      body: data ? JSON.stringify(data) : undefined, redirect: 'error', cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    });

    if (data && result.status === 409) {
      return null;
    }

    check(result.ok);
    return result.json();
  };

  api.media = async (id) => {
    check(safeId.test(id));
    const result = await transport(files + '/' + id + '?alt=media', {
      headers: { Authorization: 'Bearer ' + token.access_token },
      signal: AbortSignal.timeout(10000), redirect: 'error', cache: 'no-store',
    });
    check(result.ok);
    return result.body;
  };

  api.uploadPdf = async (parent, ref, bytes) => {
    check(safeId.test(parent) && /^[a-f0-9]{32}$/.test(ref));
    const boundary = randomBytes(32).toString('hex');
    const metadata = JSON.stringify({ name: ref + '.pdf', parents: [parent], mimeType: 'application/pdf' });
    const result = await transport('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Bearer ' + token.access_token, 'Content-Type': 'multipart/related; boundary=' + boundary },
      body: Buffer.concat([
        Buffer.from('--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + metadata +
          '\r\n--' + boundary + '\r\nContent-Type: application/pdf\r\n\r\n'),
        bytes, Buffer.from('\r\n--' + boundary + '--\r\n'),
      ]),
    });
    check(result.ok);
    return (await result.json()).id;
  };

  return api;
}

export function readSupport(message, label, now) {
  if (!message.labelIds?.includes(label) ||
      message.labelIds.some((value) => ['TRASH', 'SPAM', 'DRAFT', 'SENT'].includes(value))) {
    return null;
  }

  const headers = message.payload?.headers || [];
  const values = (name) => headers.filter((item) => item.name.toLowerCase() === name).map((item) => item.value);
  const senders = values('from');
  const raw = senders.length === 1 ? senders[0].trim() : '';
  const address = raw.match(/^[^<>,@]*<([^<>]+)>$/)?.[1] || raw;
  const at = Number(message.internalDate);

  if (!/^[^\s@<>,;"]+@[^\s@<>,;"]+$/.test(address) || address.toLowerCase() === owner ||
      !Number.isSafeInteger(at) || at <= 0 || at > now) {
    return null;
  }

  const subject = values('subject')[0]?.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/gu, ' ').trim().slice(0, 160);
  return { email: address.toLowerCase(), title: subject || 'Support email', at };
}

async function importDraft(db, marker, message, now) {
  await db.client.withSession((session) => session.withTransaction(async () => {
    const prefs = db.collection('preferences');
    const options = { session };

    if (await prefs.findOne({ _id: marker }, options)) {
      return;
    }

    const people = message ? await db.collection('contacts').find({ email: message.email }, options).limit(2).toArray() : [];
    const projects = db.collection('opportunities');
    const eligible = people.length === 1 ? await projects.find({
      contactId: people[0]._id, outcome: 'client', salesHold: null, 'project.handover.at': { $lte: message.at },
      $or: [{ 'project.end': null }, { 'project.end': { $gt: now } }],
    }, options).limit(2).toArray() : [];
    const row = eligible.length === 1 ? eligible[0] : null;
    const matched = row && projectTerms(row) && !row.project.revocation && !row.sales.optedOut;

    if (matched) {
      const hours = row.project.responseHours;
      const ticket = {
        title: message.title, ref: 'Gmail-' + marker.slice(-16), tag: supportTag(message.title),
        status: 'draft', at: message.at, due: hours ? message.at + hours * 3600000 : null, gmail: true,
      };
      const result = await projects.updateOne({ _id: row._id, 'project.revision': row.project.revision }, {
        $push: { 'project.tickets': protectTicket(db, row._id, ticket) }, $inc: { 'project.revision': 1 }, $set: { 'project.updated': now },
      }, options);
      check(result.modifiedCount === 1);
      await db.collection('audit').insertOne({
        actor: 'workspace', action: 'support-draft', reference: row._id, hash: digest(marker), at: new Date(now),
      }, options);
    }

    await prefs.insertOne({ _id: marker, review: !matched, at: new Date(now) }, options);
  }, { timeoutMS: 10000 }));
}

export async function supportBatch(db, api, label, now) {
  check(/^Label_\d+$/.test(label));
  const directory = await api(gmail + '/labels/' + label + '?fields=id,name,type');
  check(directory.id === label && directory.type === 'user' && directory.name === 'CRM Support');
  const prefs = db.collection('preferences');
  const cursor = { _id: 'workspace-gmail' };
  const page = (await prefs.findOne(cursor))?.page;
  // Without a count Gmail can return an empty body for an empty label.
  const query = new URLSearchParams({
    labelIds: label, maxResults: '15', fields: 'messages(id),nextPageToken,resultSizeEstimate',
  });

  if (page) {
    query.set('pageToken', page);
  }

  let list;

  try {
    list = await api(gmail + '/messages?' + query);
  } catch {
    await prefs.updateOne(cursor, { $unset: { page: '' } });
    throw new Error('Support scan unavailable');
  }
  const messages = list.messages || [];
  const keys = messages.map(({ id }) => 'workspace-email:' + digest(id));
  const seen = new Set((await prefs.find({ _id: { $in: keys } }).toArray()).map((row) => row._id));

  for (const [index, { id }] of messages.entries()) {
    if (seen.has(keys[index])) {
      continue;
    }

    check(/^[a-f0-9]{1,64}$/.test(id));
    const mail = await api(gmail + '/messages/' + id +
      '?format=metadata&metadataHeaders=From&metadataHeaders=Subject&fields=id,labelIds,internalDate,payload(headers)');
    check(mail.id === id);

    if (mail.labelIds?.includes(label) && !mail.labelIds.some((value) => ['TRASH', 'SPAM', 'DRAFT', 'SENT'].includes(value))) {
      await importDraft(db, keys[index], readSupport(mail, label, now), now);
    }
  }

  await prefs.updateOne(cursor, { $set: { page: list.nextPageToken || null, checked: new Date(now) } }, { upsert: true });
}

export async function inspectFolder(api, id, parent, name) {
  check(safeId.test(id) && safeId.test(parent));
  const folder = await api(files + '/' + id +
    '?fields=id,name,mimeType,parents,trashed,shortcutDetails,permissions(type,role,emailAddress)');
  check(folder.mimeType === folderType && folder.name === name && restricted(folder, parent, owner) === id);
}

export function paidProject(row, report) {
  const terms = projectTerms(row);

  if (!terms || !row.project || row.project.end || row.project.revocation || row.salesHold || !row.quote.id ||
      row.quote.signature?.hash !== row.project.hash || !Number.isSafeInteger(terms.deposit) || terms.deposit <= 0 ||
      (terms.method !== 'BACS' && report.unmatchedReversals)) {
    return false;
  }

  const payments = report.rows.filter((item) => item.agreement === digest(row.quote.id) && item.stage === 'deposit');
  return payments.length === 1 && (payments[0].method || 'Stripe') === (terms.method || 'Stripe') &&
    payments[0].state === 'Matched' && payments[0].quoteHash === row.project.hash &&
    payments[0].amount === terms.deposit;
}

export async function provisionFolder(db, api, row, root, parent, now) {
  const projects = db.collection('opportunities');
  const name = 'Client ' + digest(row.quote.id).slice(0, 24);
  const match = { _id: row._id, 'project.hash': row.project.hash, 'project.revision': row.project.revision };
  let id = row.project.driveId;

  if (!id) {
    const generated = await api(files + '/generateIds?count=1&space=drive');
    id = generated.ids?.[0];
    check(id && safeId.test(id));
    const saved = await projects.updateOne({ ...match, 'project.driveId': null }, {
      $set: { 'project.driveId': id }, $inc: { 'project.revision': 1 },
    });

    if (!saved.modifiedCount) {
      return;
    }

    match['project.revision']++;
  }

  check(safeId.test(id));
  await inspectFolder(api, root, parent, 'CRM Client Files');
  const fresh = await projects.findOne({ ...match, 'project.driveId': id });
  check(fresh && paidProject(fresh, await liveReport(db)));
  await api(files, { id, name, parents: [root], mimeType: folderType });
  await inspectFolder(api, id, root, name);
  await projects.updateOne({ ...match, 'project.driveId': id }, {
    $set: { 'project.driveChecked': now }, $inc: { 'project.revision': 1 },
  });
}

export async function syncWorkspace(db, env = process.env, transport = fetch, now = Date.now()) {
  if (env.VERCEL_ENV !== 'production' || env.CRM_WORKSPACE_SYNC !== 'true') {
    return;
  }

  const api = await googleSession(env, transport);
  check((await api(gmail + '/profile?fields=emailAddress')).emailAddress === owner);
  const root = env.CRM_DRIVE_ROOT;
  const parent = env.CRM_DRIVE_PARENT;
  check(root && parent && env.CRM_SUPPORT_LABEL);
  const results = await Promise.allSettled([
    supportBatch(db, api, env.CRM_SUPPORT_LABEL, now),
    (async () => {
      await inspectFolder(api, root, parent, 'CRM Client Files');
      check(liveConfigured(env));
      const report = await liveReport(db);
      const rows = db.collection('opportunities').find({
        outcome: 'client', 'project.hash': { $exists: true }, 'project.driveChecked': null, 'project.end': null,
      });

      for await (const row of rows) {
        if (paidProject(row, report)) {
          await provisionFolder(db, api, row, root, parent, now);
          break;
        }
      }

      await db.collection('preferences').updateOne({ _id: 'workspace-drive' },
        { $set: { checked: new Date(now) } }, { upsert: true });
    })(),
  ]);
  check(results.every((result) => result.status === 'fulfilled'));
}
