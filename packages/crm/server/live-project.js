import { check, day, digest } from './commercial.js';
import { validSource } from './live-research.js';
import { logCost, milestone, release } from './costs.js';

export function projectTerms(row) {
  const deal = row?.quote;
  const current = deal?.versions.at(-1);

  if (!current || !validSource(row._id) || row.status !== 'confirmed' || row.outcome !== 'client' ||
      row.review || row.sales?.stage !== 'won' || deal.hold || deal.contact !== row.contactId ||
      current.hash !== deal.approval?.hash || digest(current.terms) !== current.hash ||
      (row.project && row.project.hash !== current.hash)) {
    return null;
  }

  return current.terms;
}

export function projectVersion(row) {
  return digest([row._id, row.order, row.salesVersion, row.retentionVersion, row.quote?.approval?.hash,
    row.project?.revision || 0]);
}

function start(row, now) {
  const terms = projectTerms(row);
  check(terms && !row.project);
  const inputs = terms.offer === 'detail'
    ? ['Issue sheets', 'Drawing register', 'Sample drawings', 'Title blocks', 'Path patterns', 'Revision rules', 'Permissions', 'Search terms']
    : ['Workflow map', 'Approved sample', 'Field mapping', 'Permissions'];

  return {
    id: terms.agreement, hash: row.quote.approval.hash, revision: 0, started: now,
    terms, inputs: inputs.map((title) => ({ title, status: 'requested', due: now + 2 * day })),
  };
}

export function applyProject(row, form, now) {
  const terms = projectTerms(row);
  check(terms && form.get('version') === projectVersion(row));
  const action = form.get('action');
  const names = new Set(['version', 'action']);
  const field = (key) => {
    names.add(key);
    const value = form.get(key)?.trim();
    check(value && value.length <= 300 && !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/u.test(value));
    return value;
  };

  const p = action === 'start' ? start(row, now) : structuredClone(row.project);
  check(p && p.revision < 2000 && digest(p.terms) === p.hash);

  if (action === 'start') {
    check(field('confirmed') === 'yes');
  } else if (action === 'ready') {
    check(!p.ready && p.inputs.every((item) => ['approved', 'waived'].includes(item.status)));
    p.ready = { at: now, acceptance: terms.acceptance, target: terms.offer === 'detail' ? now + 42 * day : null };
  } else if (['received', 'approved', 'rejected', 'waived'].includes(action)) {
    const item = p.inputs[Number(field('index'))];
    check(!p.ready && item && (item.status === 'received'
      ? ['approved', 'rejected'].includes(action)
      : ['requested', 'rejected'].includes(item.status) && ['received', 'waived'].includes(action)));
    item.reason = ['waived', 'rejected'].includes(action) ? field('reason') : null;
    item.status = action;
    item.at = now;
  } else if (action === 'cost') {
    const value = field('value');
    const date = field('date');
    check(/^\d{1,7}(\.\d{1,2})?$/.test(value) && Number(value) > 0 && Date.parse(date) <= now);
    logCost(p, { kind: field('kind'), value, date, ref: field('ref') });
  } else if (action === 'task') {
    const kind = field('kind');
    check(p.ready && !p.finalAccepted && ['Build', 'Defect', 'Change request'].includes(kind));
    p.tasks ??= [];
    p.tasks.push({ kind, title: field('title'), at: now, blocking: kind !== 'Change request' });
  } else if (action === 'done') {
    const task = p.tasks?.[Number(field('index'))];
    check(task && !task.done);
    task.done = now;
  } else if (action === 'release') {
    check(p.ready);
    release(p, field('build'), field('health'));
  } else if (action === 'demo') {
    milestone(p, field('title'), field('build'), field('decision'), now);
  } else if (action === 'final') {
    const demo = p.milestones?.at(-1);
    check(!p.finalAccepted && demo && demo.hash === field('hash') && demo.demo === p.deployment?.version &&
      p.deployment.health === 'healthy' && !p.tasks?.some((task) => task.blocking && !task.done));
    p.finalAccepted = { at: now, hash: demo.hash, build: demo.demo, evidence: field('evidence') };
  } else if (action === 'handover') {
    check(!p.handover && p.finalAccepted && p.deployment.health === 'healthy' &&
      p.finalAccepted.build === p.deployment.version && field('confirmed') === 'yes');
    p.handover = { at: now, training: field('training'), support: field('support'), evidence: field('evidence') };
    p.reviewDue = now + 30 * day;
  } else if (action === 'review') {
    check(p.handover && !p.review);
    p.review = { at: now, notes: field('notes') };
  } else {
    throw new Error('Unknown project action');
  }

  check(form.size === names.size && [...names].every((name) => form.getAll(name).length === 1));
  p.revision++;
  p.updated = now;
  return p;
}

export async function saveProject(db, actor, id, form) {
  check(actor && validSource(id) && id.startsWith('booking:'));

  await db.client.withSession((session) => session.withTransaction(async () => {
    const rows = db.collection('opportunities');
    const row = await rows.findOne({ _id: id }, { session });
    const project = applyProject(row, form, Date.now());
    const result = await rows.updateOne({ _id: id }, { $set: { project } }, { session });
    check(result.modifiedCount === 1);

    await db.collection('audit').insertOne({
      actor, action: 'project-' + form.get('action'), reference: id, revision: project.revision,
      hash: project.hash, at: new Date(project.updated),
    }, { session });
  }, { timeoutMS: 10000 }));
}
