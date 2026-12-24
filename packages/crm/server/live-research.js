import { protect, reveal } from './private-fields.js';
import { combineContext, ownerInput, ownerLabels, qualify } from './research-context.js';
import { research, offers, validDate } from './research.js';
import { priceGuide } from './offers.js';

const metrics = ['people', 'times', 'minutes', 'rate', 'reduction'];
const evidence = ['company', 'website', 'profile', 'turnover', 'period', 'source', 'checked'];
const allowed = new Set(['action', 'version', 'offer', 'reason', 'need', 'setupLimit', 'audit',
  ...Object.keys(ownerLabels), ...metrics, ...evidence]);

export function validSource(id) {
  return /^(booking|enquiry):[a-f0-9]{32}$/.test(id);
}

function reference(value) {
  try {
    const url = new URL(value);

    if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
        url.hostname.includes('.') && !url.search && !url.hash) {
      return url.href;
    }
  } catch {
    return null;
  }

  return null;
}

function input(fields, now) {
  const owner = ownerInput(fields);
  const sources = {};
  const numbers = {};

  if (!owner || new Set(fields.keys()).size !== fields.size) {
    return null;
  }

  for (const [key, value] of fields) {
    if (!allowed.has(key) || value.length > 500 || /[\x00-\x09\x0b\x0c\x0e-\x1f\u202a-\u202e\u2066-\u2069]/u.test(value)) {
      return null;
    }
  }

  for (const key of evidence) {
    const value = fields.get(key)?.trim();

    if (!value) {
      continue;
    }

    const url = ['website', 'profile', 'source'].includes(key);
    sources[key] = url ? reference(value) : value;

    if (!sources[key]) {
      return null;
    }
  }

  const today = now.toISOString().slice(0, 10);

  if ((sources.checked && (!validDate(sources.checked) || sources.checked > today)) ||
      (sources.turnover && (!/^\d{1,13}$/.test(sources.turnover) || !sources.source ||
        !validDate(sources.period) || sources.period > (sources.checked || today)))) {
    return null;
  }

  for (const key of metrics) {
    const value = fields.get(key);

    if (value) {
      if (!/^\d{1,5}(\.\d{1,2})?$/.test(value)) {
        return null;
      }

      numbers[key] = Number(value);
    }
  }

  return { owner, sources, numbers };
}

export function researchDetails(row) {
  const saved = { ...row.research };

  for (const name of ['owner', 'sources', 'numbers']) {
    saved[name] = reveal(row._id, ['research', name], saved[name]);
  }

  if (saved.decision) {
    saved.decision = { ...saved.decision, reason: reveal(row._id, ['decision', saved.decision.version], saved.decision.reason) };
  }

  return saved;
}

export function liveBrief(row) {
  const saved = researchDetails(row);
  const guest = qualify(row.kind, row.qualification || { kind: row.kind });
  const { answers, context } = combineContext(guest, saved.owner || {}, row.updatedAt.toISOString().slice(0, 10));
  const brief = research({}, [], { ...answers, ...saved.numbers });

  if (!brief.capacity) {
    brief.capacity = guest.capacity;
  }

  brief.questions = [...new Set([...guest.prompts, ...brief.questions])];
  const version = [row.order, row.qualificationOrder || 0, row.retentionVersion || 0, saved.revision || 0].join('-');
  const choice = saved.decision?.version === version ? saved.decision : null;
  const suggested = brief.recommendation.offer;
  const selected = choice?.offer || (suggested === 'discovery' ? row.kind : suggested);

  return { brief, context, choice, selected, suggested, version };
}

export async function saveResearch(db, actor, id, fields) {
  if (!validSource(id)) {
    return false;
  }

  return db.client.withSession((session) => session.withTransaction(async () => {
    const collection = db.collection('opportunities');
    const row = await collection.findOne({ _id: id }, { session });

    if (!row || row.status === 'cancelled' || row.outcome === 'unsuccessful' ||
        fields.get('version') !== liveBrief(row).version) {
      return false;
    }

    const action = fields.get('action');
    const now = new Date();
    const previous = row.research || {};
    const revision = (previous.revision || 0) + 1;
    const next = { revision, at: now };

    if (action === 'save') {
      const data = input(fields, now);

      if (!data || fields.has('offer') || fields.has('reason')) {
        return false;
      }

      const updated = liveBrief({ ...row, research: data });

      if (Object.keys(data.numbers).length && !updated.brief.capacity?.people) {
        return false;
      }

      Object.assign(next, data);
    } else if (action === 'decide') {
      const offer = fields.get('offer');
      const reason = fields.get('reason')?.trim();
      const { brief, context, suggested } = liveBrief(row);

      if (fields.size !== 4 || !Object.hasOwn(offers, offer) || !reason || reason.length > 500 ||
          /[\x00-\x1f\u202a-\u202e\u2066-\u2069]/u.test(reason)) {
        return false;
      }

      const sameScope = offer === suggested || (suggested === 'discovery' && offer === row.kind);
      const guide = priceGuide(offer, context, sameScope ? brief.capacity : null);
      const decision = {
        offer, reason, suggested, at: now, version: [row.order, row.qualificationOrder || 0, row.retentionVersion || 0, revision].join('-'),
        pricing: guide ? { version: guide.version, fee: guide.suggested, monthly: guide.monthly || 0 } : null,
      };
      Object.assign(next, previous, { decision, revision, at: now });
    } else {
      return false;
    }

    if (action === 'save') {
      for (const name of ['owner', 'sources', 'numbers']) {
        next[name] = protect(db, id, ['research', name], next[name]);
      }
    } else {
      next.decision.reason = protect(db, id, ['decision', next.decision.version], next.decision.reason);
    }

    const update = { $set: { research: next } };

    if (action === 'decide') {
      update.$push = { researchHistory: next.decision };
    }

    await collection.updateOne({ _id: id }, update, { session });
    await db.collection('audit').insertOne({
      actor, action: 'research-' + action, reference: id, revision, at: now,
    }, { session });

    return true;
  }));
}
