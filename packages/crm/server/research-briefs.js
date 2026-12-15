import { offers, research } from './research.js';

const day = 86400000;

// This rehearsal deliberately has no production database or delivery adapter.
export function briefStore(db) {
  if (db.databaseName !== 'crm_research_synthetic' || db.client.options.srvHost ||
      !db.client.options.hosts?.length || !db.client.options.hosts.every(({ host }) => host === '127.0.0.1')) {
    throw new Error('Use an isolated synthetic research database');
  }

  const briefs = db.collection('briefs');

  async function refresh(meeting, now, draft) {
    const { id, revision, start, cancelled, lead, candidates, answers } = meeting;

    if (!/^demo-[a-z]+$/.test(id) || !Number.isSafeInteger(revision) || revision < 1 ||
        !Number.isSafeInteger(start) || !Number.isSafeInteger(now) || typeof cancelled !== 'boolean') {
      throw new Error('Invalid meeting');
    }

    const active = !cancelled && start > now;
    const fields = {
      revision, start, cancelled,
      attendee: lead.attendee, practice: lead.name,
      brief: cancelled ? null : research(lead, candidates, answers, draft),
      reminder: active ? { due: Math.max(now, start - day), state: 'pending' } : null,
      override: null,
    };

    // One document per meeting. A stale update cannot replace a newer brief or its reminder.
    try {
      return await briefs.findOneAndUpdate(
        { _id: id, revision: { $lt: revision } },
        { $set: fields, $setOnInsert: { decisions: [] } },
        { upsert: true, returnDocument: 'after' }
      );
    } catch (error) {
      if (error.code !== 11000) {
        throw error;
      }

      return briefs.findOne({ _id: id });
    }
  }

  async function override(id, revision, offer, reason, now) {
    if (!Object.hasOwn(offers, offer) || typeof reason !== 'string' || !reason.trim() || reason.length > 240) {
      throw new Error('Choose an offer and give a reason');
    }

    const decision = { revision, offer, reason: reason.trim(), at: now };

    return briefs.findOneAndUpdate(
      { _id: id, revision, cancelled: false, start: { $gt: now } },
      { $set: { override: decision }, $push: { decisions: decision } },
      { returnDocument: 'after' }
    );
  }

  async function prepareReminder(id, revision, now) {
    return briefs.findOneAndUpdate(
      { _id: id, revision, cancelled: false, start: { $gt: now },
        'reminder.due': { $lte: now }, 'reminder.state': 'pending' },
      { $set: {
        'reminder.state': 'draft',
        'reminder.subject': 'Your discovery call brief is ready',
        'reminder.body': 'Review the latest call brief in your private CRM before the meeting. https://www.william-purnell.com/crm',
      } },
      { returnDocument: 'after' }
    );
  }

  return { refresh, override, prepareReminder, read: (id) => briefs.findOne({ _id: id }) };
}
