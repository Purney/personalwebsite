import { offers, research } from './research.js';
import { ownerDraft } from './research-reminder.js';

const day = 86400000;

// This rehearsal deliberately has no production database or delivery adapter.
export function requireSynthetic(db) {
  if (db.databaseName !== 'crm_research_synthetic' || db.client.options.srvHost ||
      !db.client.options.hosts?.length || !db.client.options.hosts.every(({ host }) => host === '127.0.0.1')) {
    throw new Error('Use an isolated synthetic research database');
  }
}

export function briefStore(db, build = null) {
  requireSynthetic(db);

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
      context: cancelled ? null : meeting.context ?? null,
      attendee: lead.attendee, practice: lead.name,
      brief: cancelled ? null : research(lead, build ? [] : candidates, answers ?? {}, draft),
      reminder: active ? { due: Math.max(now, start - day), state: 'pending' } : null,
      override: null,
    };

    // Replace the stale reminder before any slow request. Only the revision winner may incur cost.
    let saved;

    try {
      saved = await briefs.findOneAndUpdate(
        { _id: id, erased: { $ne: true }, revision: { $lt: revision } },
        { $set: fields, $setOnInsert: { decisions: [] } },
        { upsert: true, returnDocument: 'after' }
      );
    } catch (error) {
      if (error.code !== 11000) {
        throw error;
      }

      return read(id);
    }

    if (!build || !active) {
      return saved;
    }

    let enriched;

    try {
      enriched = await build(meeting);
    } catch {
      // Keep the local brief. Never retry an uncertain provider call for this revision.
      return briefs.findOne({ _id: id });
    }

    const current = await briefs.findOneAndUpdate(
      { _id: id, revision, cancelled: false },
      { $set: { brief: enriched } },
      { returnDocument: 'after' }
    );

    return current ?? briefs.findOne({ _id: id });
  }

  async function override(id, revision, offer, reason, now) {
    if (!Object.hasOwn(offers, offer) || typeof reason !== 'string' || !reason.trim() || reason.length > 240) {
      throw new Error('Choose an offer and give a reason');
    }

    const decision = { revision, offer, reason: reason.trim(), at: now };

    return ownerDraft(await briefs.findOneAndUpdate(
      { _id: id, revision, cancelled: false, start: { $gt: now } },
      { $set: { override: decision }, $push: { decisions: decision } },
      { returnDocument: 'after' }
    ));
  }

  async function prepareReminder(id, revision, now) {
    return ownerDraft(await briefs.findOneAndUpdate(
      { _id: id, revision, cancelled: false, start: { $gt: now },
        'reminder.due': { $lte: now }, 'reminder.state': 'pending' },
      { $set: { 'reminder.state': 'draft' } },
      { returnDocument: 'after' }
    ));
  }

  async function draftDue(now) {
    const due = await briefs.find({
      cancelled: false, start: { $gt: now }, 'reminder.state': 'pending', 'reminder.due': { $lte: now },
    }, { projection: { revision: 1 } }).sort({ 'reminder.due': 1 }).limit(25).toArray();
    const drafts = await Promise.all(due.map((item) => prepareReminder(item._id, item.revision, now)));

    return drafts.filter(Boolean).length;
  }

  async function read(id) {
    return ownerDraft(await briefs.findOne({ _id: id }));
  }

  return { refresh, override, prepareReminder, draftDue, read };
}
