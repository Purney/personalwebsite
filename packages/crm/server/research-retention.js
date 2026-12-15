import { requireSynthetic } from './research-briefs.js';

function instant(value) {
  return Number.isSafeInteger(value) && value > 0 && Number.isFinite(new Date(value).getTime());
}

export function researchExpiry(activity) {
  if (!instant(activity)) {
    return null;
  }

  const target = new Date(activity);
  const day = target.getUTCDate();

  target.setUTCMonth(target.getUTCMonth() + 4, 0);
  target.setUTCDate(Math.min(day, target.getUTCDate()));

  return instant(target.getTime()) ? target.getTime() : null;
}

// A trusted lifecycle snapshot covers ALL opportunities for one resolved contact.
// Never group by company, email or name. Cancellation alone is not an outcome.
function candidate(record, now) {
  if (!instant(now) || record?.resolved !== true || record.paying !== false ||
      !Number.isSafeInteger(record.version) || record.version < 1 ||
      !Array.isArray(record.links) || !record.links.length || record.links.length > 100) {
    return null;
  }

  const seen = new Set();
  let last = 0;

  for (const link of record.links) {
    if (link?.outcome !== 'unsuccessful' || typeof link.id !== 'string' || !/^demo-[a-z]+$/.test(link.id) ||
        seen.has(link.id) || !Number.isSafeInteger(link.revision) || link.revision < 1 ||
        !instant(link.activity) || link.activity > now) {
      return null;
    }

    seen.add(link.id);
    last = Math.max(last, link.activity);
  }

  const expires = researchExpiry(last);

  return expires && expires <= now ? { id: record._id, version: record.version, expires } : null;
}

export function retentionRehearsal(db) {
  requireSynthetic(db);

  const lifecycle = db.collection('synthetic_lifecycle');
  const briefs = db.collection('briefs');

  async function eligible(record, now, session) {
    const plan = candidate(record, now);

    if (!plan) {
      return null;
    }

    for (const { id, revision } of record.links) {
      const filter = { _id: id, revision, erased: { $ne: true }, $or: [
        { cancelled: true }, { start: { $lte: now } },
      ] };

      if (!await briefs.findOne(filter, { session, projection: { _id: 1 } })) {
        return null;
      }

      const matches = await lifecycle.countDocuments({ 'links.id': id }, { session, limit: 2 });

      if (matches !== 1) {
        return null;
      }
    }

    return plan;
  }

  async function preview(now) {
    const plans = [];

    for await (const record of lifecycle.find({ erased: { $ne: true } })) {
      const plan = await eligible(record, now);

      if (plan) {
        plans.push(plan);
      }
    }

    return plans;
  }

  async function erase(plan, now) {
    if (typeof plan?.id !== 'string' || !Number.isSafeInteger(plan.version)) {
      return 0;
    }

    return db.client.withSession((session) => session.withTransaction(async () => {
      const record = await lifecycle.findOne({ _id: plan.id, version: plan.version }, { session });
      const current = await eligible(record, now, session);

      if (!current || current.expires !== plan.expires) {
        return 0;
      }

      for (const { id, revision } of record.links) {
        const result = await briefs.replaceOne({ _id: id, revision }, { erased: true }, { session });

        if (result.modifiedCount !== 1) {
          throw new Error('Research changed during erasure');
        }
      }

      await lifecycle.replaceOne({ _id: plan.id, version: plan.version }, { erased: true }, { session });

      return record.links.length;
    }));
  }

  return { preview, erase };
}
