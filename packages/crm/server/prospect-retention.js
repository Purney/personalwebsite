import { researchExpiry } from './research-retention.js';
import { salesView } from './live-sales.js';

const command = /^(booking|enquiry):([0-9a-f]{32}):(\d{1,7}):(\d{1,9}):(open|unsuccessful|client|contact)$/;

// Classifying a prospect does not count as customer activity.
export async function classifyProspect(db, actor, value) {
  const match = typeof value === 'string' && command.exec(value);

  if (!match) {
    return false;
  }

  const [, kind, id, order, version, action] = match;
  const source = kind + ':' + id;

  return db.client.withSession((session) => session.withTransaction(async () => {
    const now = new Date();
    const filter = {
      _id: source,
      order: Number(order),
      retentionVersion: version === '0' ? { $exists: false } : Number(version),
    };
    const fields = action === 'contact' ? { outcome: 'open', lastContact: now } : { outcome: action };

    if (action === 'unsuccessful') {
      filter.$or = [{ status: { $ne: 'confirmed' } }, { start: { $lte: now } }];
    }

    if (action !== 'open') {
      filter.outcome = { $ne: 'client' };
    }

    const change = { $set: fields, $inc: { retentionVersion: 1 }, $unset: { 'sales.draft': '' } };
    const result = await db.collection('opportunities').updateOne(filter, change, { session });

    if (!result.modifiedCount) {
      return false;
    }

    await db.collection('audit').insertOne({
      actor, action: 'retention-' + action, reference: source, at: now,
    }, { session });

    return true;
  }));
}

export async function retentionReview(db, now = new Date()) {
  const rows = await db.collection('opportunities').aggregate([
    { $project: {
      contactId: 1, projectName: 1, kind: 1, order: 1, review: 1, outcome: 1, retentionVersion: 1,
      status: 1, start: 1, createdAt: 1, sales: 1, salesHold: 1, activity: { $max: ['$updatedAt', '$lastContact'] },
    } },
    { $lookup: { from: 'contacts', localField: 'contactId', foreignField: '_id', as: 'person' } },
    { $project: {
      contactId: 1, projectName: 1, kind: 1, order: 1, review: 1, outcome: 1, retentionVersion: 1,
      status: 1, start: 1, createdAt: 1, sales: 1, salesHold: 1, activity: 1,
      name: { $first: '$person.name' }, email: { $first: '$person.email' },
    } },
    { $sort: { activity: -1, _id: 1 } },
  ]).toArray();

  const groups = new Map();
  const emails = new Map();

  for (const row of rows) {
    const view = salesView(row, +now);
    row.stage = view.label;
    row.next = view.tasks[0];
    row.due = view.due;
    delete row.sales;

    if (!groups.has(row.contactId)) {
      groups.set(row.contactId, []);
    }

    groups.get(row.contactId).push(row);

    if (!emails.has(row.email)) {
      emails.set(row.email, new Set());
    }

    emails.get(row.email).add(row.contactId);
  }

  const results = [];

  for (const links of groups.values()) {
    const person = links[0];
    const expiry = researchExpiry(person.activity?.getTime());
    const paid = links.some((item) => item.outcome === 'client');
    const ambiguous = !person.contactId || !person.email || emails.get(person.email).size !== 1 ||
      links.some((item) => item.review || !item.activity);
    const closed = links.every((item) => item.outcome === 'unsuccessful' &&
      (item.status !== 'confirmed' || item.start <= now));
    const due = Boolean(expiry && expiry <= now.getTime());
    let state = 'open';

    if (paid) {
      state = 'client';
    } else if (ambiguous || !expiry) {
      state = 'match';
    } else if (closed) {
      state = due ? 'due' : 'scheduled';
    } else if (due) {
      state = 'classify';
    }

    results.push({ links, state, expiry });
  }

  const priority = ['due', 'classify', 'match', 'scheduled', 'open', 'client'];

  return results.sort((a, b) => priority.indexOf(a.state) - priority.indexOf(b.state) || a.expiry - b.expiry);
}
