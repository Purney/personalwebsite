import { protectProject } from './private-fields.js';
import { check, day, digest } from './commercial.js';
import { validSource } from './live-research.js';
import { logCost, milestone, release } from './costs.js';
import { nextMonth } from './billing.js';
import { cycle, supportTag } from './usage.js';
import { liveConfigured, liveReport } from './stripe-live.js';

export const portalSections = Object.freeze({
  inputs: 'Onboarding checklist',
  milestones: 'Project milestones',
  documents: 'Shared documents',
  tickets: 'Support history',
});

// Only explicitly authored titles can enter the preview. Never project raw project records.
export function portalDraft(project, now) {
  if (!project || project.revocation || (project.end && (!project.revokeDue || now >= project.revokeDue))) {
    return null;
  }

  const documentsOnly = Boolean(project.end && now >= project.end);
  const overview = { documentsOnly };

  if (!documentsOnly) {
    const meetings = (project.portalDraft || []).filter((item) => item.section === 'meetings' && item.at > now)
      .map(({ title, at }) => ({ title, at })).sort((a, b) => a.at - b.at);

    if (meetings.length) {
      overview.meetings = meetings;
    }
  }

  for (const key of documentsOnly ? ['documents'] : Object.keys(portalSections)) {
    overview[key] = (project.portalDraft || []).filter((item) => item.section === key)
      .map(({ title }) => ({ title }));
  }

  return overview;
}

export function deliverySummary(p, now) {
  const tasks = (p.tasks || []).filter((task) => task.blocking);
  const complete = tasks.filter((task) => task.done).length;
  const hours = (p.costs || []).reduce((sum, cost) =>
    sum + (cost.kind === 'day' ? 7 : cost.kind === 'hours' ? cost.minutes / 60 : 0), 0);

  return {
    complete, total: tasks.length, hours,
    overdue: tasks.filter((task) => !task.done && task.due && task.due < now).length,
    changes: (p.tasks || []).filter((task) => !task.blocking && !task.done).length,
  };
}

export function planSteps(offer) {
  return [
    ...(offer === 'detail'
      ? ['Validate issue sheets and permissions', 'Map drawing paths and index descriptions', 'Test search against sample drawings']
      : ['Validate workflow and access', 'Build the approved automation', 'Test exceptions and manual recovery']),
    'Review MVP against acceptance criteria', 'Resolve feedback and demonstrate final build',
  ];
}

export function settlement(row, report) {
  const terms = projectTerms(row);
  const agreement = row.quote?.id && digest(row.quote.id);
  const linked = report?.rows.filter((entry) => entry.agreement === agreement) || [];
  const stages = terms?.method === 'BACS' ? ['deposit', 'balance'] : ['deposit', 'balance', 'monthly'];
  const missing = stages.filter((stage) => {
    const evidence = linked.filter((entry) => entry.stage === stage);

    return !terms || !Number.isSafeInteger(terms[stage]) || !row.quote?.signature?.hash || !agreement || !evidence.length || (stage !== 'monthly' && evidence.length !== 1) ||
      evidence.some((item) => (item.method || 'Stripe') !== (terms.method || 'Stripe') ||
        item.state !== 'Matched' || item.amount !== terms[stage] || item.quoteHash !== row.quote.signature?.hash);
  });

  if (report?.unmatchedReversals && terms?.method !== 'BACS') {
    missing.push('reversal review');
  }

  return missing;
}

export function allowance(p, now, service) {
  const plans = p.terms?.services ?? [{ id: 'issue', name: 'Issue-sheet processing', minutes: 120 }];
  const subscription = { started: p.handover.at };
  const { from } = cycle({ subscription }, now);
  const services = plans.map((item) => {
    const usage = p.usage?.filter((entry) => (entry.service ?? 'issue') === item.id);
    return { ...item, ...cycle({ subscription, usage }, now, item.minutes) };
  });

  if (service !== undefined) {
    const selected = services.find((item) => item.id === service);
    check(selected);
    return selected;
  }

  const remaining = services.reduce((sum, item) => sum + item.remaining, 0);
  const minutes = services.reduce((sum, item) => sum + item.minutes, 0);
  return { from, remaining, minutes, services };
}

export function projectTerms(row) {
  const deal = row?.quote;
  const current = deal?.versions.at(-1);

  if (!current || !validSource(row._id) || row.status !== 'confirmed' || row.outcome !== 'client' ||
      row.review || row.sales?.stage !== 'won' || deal.hold || deal.contact !== row.contactId ||
      current.hash !== deal.approval?.hash || digest(current.terms) !== current.hash ||
      (current.terms.signing === 'manual' && deal.signature?.hash !== current.hash) ||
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
  check(p && digest(p.terms) === p.hash);

  if (action === 'start') {
    check(field('confirmed') === 'yes');
  } else if (action === 'unpublish-pdf') {
    const ref = field('ref');
    check(p.downloads?.some((entry) => entry.ref === ref));
    p.downloads = p.downloads.filter((entry) => entry.ref !== ref);
  } else if (action === 'cancel-invite') {
    check(field('confirmed') === 'yes' && p.invitation);
    delete p.invitation;
  } else if (action === 'suspend-login') {
    const id = field('member');
    const person = [p.member, ...(p.readers || [])].find((item) => item?.id === id);
    check(process.env.PORTAL_NATIVE_LIVE === 'enabled' && field('confirmed') === 'yes' && person && !person.suspended);
    person.suspended = now;
    delete p.invitation;
  } else if (action === 'remove-reader') {
    const id = field('member');
    check(field('confirmed') === 'yes' && p.readers?.some((item) => item.id === id));
    p.readers = p.readers.filter((item) => item.id !== id);
  } else if (action === 'withdraw') {
    check(field('confirmed') === 'yes' && (p.member || p.invitation));
    delete p.member;
    delete p.readers;
    delete p.invitation;
    delete p.sharedDemo;
    delete p.published;
  } else if (action === 'publish') {
    check(field('confirmed') === 'yes' && portalDraft(p, now) && !p.end);
    p.published = structuredClone(p.portalDraft || []);
  } else if (action === 'portal-add' || action === 'portal-meeting') {
    const meeting = action === 'portal-meeting';
    const section = meeting ? 'meetings' : field('section');
    const title = field('title');
    check((meeting || Object.hasOwn(portalSections, section)) && !p.revocation && (!p.end || now < p.end));
    const at = meeting ? Date.parse(field('start') + 'Z') : null;
    check(!meeting || (Number.isFinite(at) && at > now && at <= now + 365 * day && (!p.end || at < p.end)));
    check(title.length <= 140 && !/(?:https?:|www\.|[\\/]|@)/i.test(title));
    p.portalDraft ??= [];
    check(p.portalDraft.length < 60 && !p.portalDraft.some((entry) =>
      entry.section === section && entry.title === title && (!meeting || entry.at === at)));
    p.portalDraft.push(meeting ? { section, title, at } : { section, title });
  } else if (action === 'portal-remove') {
    const index = field('index');
    const draft = portalDraft(p, now);
    check(draft && /^(0|[1-9]\d?)$/.test(index) && p.portalDraft?.[index] &&
      (!draft.documentsOnly || p.portalDraft[index].section === 'documents'));
    p.portalDraft.splice(Number(index), 1);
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
    item.owner = action === 'received' ? 'William' : 'Client';
    item.at = now;
  } else if (action === 'assign-input') {
    const item = p.inputs[Number(field('index'))];
    const owner = field('owner');
    const due = Date.parse(field('due') + 'Z');
    check(!p.ready && item && !['approved', 'waived'].includes(item.status) &&
      ['Client', 'William'].includes(owner) && Number.isFinite(due) && due > now && due <= now + 365 * day);
    item.owner = owner;
    item.due = due;
  } else if (action === 'cost') {
    const value = field('value');
    const date = field('date');
    check(/^\d{1,7}(\.\d{1,2})?$/.test(value) && Number(value) > 0 && Date.parse(date) <= now);
    const ledger = { costs: p.costs, terms: { hourly: 5000, daily: 35000 } };
    logCost(ledger, { kind: field('kind'), value, date, ref: field('ref') });
    p.costs = ledger.costs;
  } else if (action === 'plan') {
    const hours = Number(field('hours'));
    const days = Number(field('days'));
    check(p.ready && !p.plan && !p.finalAccepted && Number.isInteger(days) && days >= 5 && days <= 730 &&
      Number.isInteger(hours) && hours > 0 && hours <= 10000);
    const steps = planSteps(terms.offer);
    p.plan = { hours, days, at: now };
    p.tasks ??= [];

    steps.forEach((title, index) => {
      p.tasks.push({ kind: 'Build', title, blocking: true, at: now,
        due: now + Math.ceil(days * (index + 1) / steps.length) * day });
    });
  } else if (action === 'scope') {
    const task = p.tasks?.[Number(field('index'))];
    const hours = Number(field('hours'));
    check(task?.kind === 'Change request' && !task.done && !task.blocking && !p.finalAccepted &&
      Number.isInteger(hours) && hours >= 1 && hours <= 10000 && Number.isSafeInteger(terms.hourly) && terms.hourly > 0);
    task.estimates ??= [];
    task.estimates.push({ at: now, impact: field('impact'), hours, price: hours * terms.hourly });
  } else if (action === 'scope-approve') {
    const task = p.tasks?.[Number(field('index'))];
    const estimate = task?.estimates?.at(-1);
    check(estimate && !task.blocking && !task.done && !p.finalAccepted && field('hash') === digest(estimate));
    task.approval = { at: now, evidence: field('evidence'), hash: digest(estimate) };
    task.blocking = true;
  } else if (action === 'share-demo') {
    const demo = p.milestones?.at(-1);
    check(p.member && !p.end && !p.finalAccepted && demo && demo.hash === field('hash') &&
      p.sharedDemo?.hash !== demo.hash && field('confirmed') === 'yes');
    demo.requiresClientDecision = true;
    p.sharedDemo = { label: 'v' + demo.version + ' · ' + demo.label, hash: demo.hash };
  } else if (action === 'begin') {
    const task = p.tasks?.[Number(field('index'))];
    check(task?.blocking && !task.started && !task.done && !p.finalAccepted);
    task.started = now;
  } else if (action === 'demo-source') {
    const demo = p.milestones?.at(-1);
    const recording = field('recording');
    check(demo && !demo.recording && demo.hash === field('hash') && /^\d{1,18}$/.test(recording));
    demo.recording = recording;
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
    const build = field('build');
    check(p.ready && (!p.end || now < p.end));

    if (p.finalAccepted && !p.handover && build !== p.finalAccepted.build) {
      p.previousAcceptance = p.finalAccepted;
      p.finalAccepted = null;
    }

    const previous = p.deployment;
    release(p, build, field('health'));

    if (previous?.version === build && previous.checked) {
      Object.assign(p.deployment, { checked: previous.checked, observed: previous.observed });
    }
  } else if (action === 'demo') {
    milestone(p, field('title'), field('build'), field('decision'), now);
    delete p.sharedDemo;
  } else if (action === 'final') {
    const demo = p.milestones?.at(-1);
    check(p.deployment?.observed !== 'down');
    check(!p.finalAccepted && demo && demo.hash === field('hash') && demo.demo === p.deployment?.version &&
      p.deployment.health === 'healthy' && !p.tasks?.some((task) => task.blocking && !task.done));
    if (demo.requiresClientDecision || p.sharedDemo) {
      check(p.sharedDemo?.hash === demo.hash && p.sharedDemo.decision?.value === 'Approve' &&
        p.sharedDemo.decision.member === p.member?.id);
    }
    p.finalAccepted = { at: now, hash: demo.hash, build: demo.demo, evidence: field('evidence') };
  } else if (action === 'handover') {
    check(p.deployment?.observed !== 'down');
    check(!p.handover && p.finalAccepted && p.deployment.health === 'healthy' &&
      p.finalAccepted.build === p.deployment.version && field('confirmed') === 'yes');
    p.handover = { at: now, training: field('training'), support: field('support'), evidence: field('evidence') };
    p.reviewDue = now + 30 * day;
  } else if (action === 'review') {
    check(p.handover && !p.review);
    p.review = { at: now, notes: field('notes') };
  } else if (action === 'permission') {
    check(p.review && !p.end && ['granted', 'refused', 'withdrawn'].includes(field('decision')));
    p.permissions ??= [];
    p.permissions.push({ at: now, decision: form.get('decision'), reference: field('reference') });
  } else if (action === 'notice') {
    check(p.handover && !p.end && field('confirmed') === 'yes');
    p.end = nextMonth(now);
    p.revokeDue = p.end + 60 * day;
  } else if (action === 'exit') {
    check(p.end && now >= p.end && !p.exit);
    p.exit = { at: now, evidence: field('evidence') };
  } else if (action === 'revoke') {
    check(p.exit && now >= p.revokeDue && !p.revocation);
    p.revocation = { at: now, evidence: field('evidence') };
  } else if (p.handover && (!p.end || now < p.end) && action === 'ticket') {
    const title = field('title');
    const ref = field('ref');
    const deadline = form.get('due');
    const due = deadline ? Date.parse(field('due') + 'Z') : p.responseHours ? now + p.responseHours * 3600000 : NaN;
    p.tickets ??= [];
    check(Number.isFinite(due) && !p.tickets.some((ticket) => ticket.ref === ref));
    p.tickets.push({ title, ref, due, tag: supportTag(title), at: now, status: 'draft' });
  } else if (action === 'reject-mail') {
    const index = Number(field('index'));
    const ticket = p.tickets?.[index];
    check(Number.isInteger(index) && index >= 0 && ticket?.gmail && ticket.status === 'draft' && (!p.end || now < p.end));
    p.tickets.splice(index, 1);
  } else if (action === 'response-hours') {
    const hours = Number(field('hours'));
    check(p.handover && !p.end && Number.isInteger(hours) && hours >= 0 && hours <= 744);
    p.responseHours = hours || null;
  } else if (action === 'escalate' || action === 'deescalate') {
    const ticket = p.tickets?.[Number(field('index'))];
    check(p.handover && ticket?.status === 'open' && (!p.end || now < p.end) &&
      Boolean(ticket.escalated) === (action === 'deescalate'));
    ticket.escalated = action === 'escalate' ? now : null;
  } else if (action === 'client-reply') {
    const ticket = p.tickets?.[Number(field('index'))];
    check(p.member && ticket?.client === p.member.id && ticket.status === 'open' && (!p.end || now < p.end) &&
      field('confirmed') === 'yes' && (ticket.conversation || []).length < 100);
    ticket.conversation ??= [];
    ticket.conversation.push({ author: 'William', at: now, text: field('message') });
    ticket.replies ??= [];
    ticket.replies.push({ at: now, reference: 'Portal' });
    ticket.needsReview = false;
  } else if (action === 'reply') {
    const ticket = p.tickets?.[Number(field('index'))];
    check(ticket?.status === 'open' && (!p.end || now < p.end));
    ticket.replies ??= [];
    ticket.replies.push({ at: now, reference: field('reference') });
    ticket.needsReview = false;
  } else if (action === 'open' || action === 'resolve') {
    const ticket = p.tickets?.[Number(field('index'))];
    check(ticket && (!p.end || now < p.end) && ticket.status === (action === 'open' ? 'draft' : 'open'));

    if (action === 'open') {
      check(!p.end || now < p.end);
      if (ticket.gmail) {
        check(field('verified') === 'yes');
      }

      if (!ticket.due) {
        ticket.due = Date.parse(field('due') + 'Z');
        check(Number.isFinite(ticket.due));
      }

      const tag = field('tag');
      check(['Question', 'Defect', 'Hosting', 'Issue sheet', 'New work'].includes(tag));
      Object.assign(ticket, { tag, status: 'open', reviewed: now });
    } else {
      Object.assign(ticket, { status: 'closed', resolved: now, resolution: field('notes'), needsReview: false, escalated: null });
    }
  } else if (action === 'estimate') {
    const minutes = Number(field('minutes'));
    const ref = field('ref');
    check(p.handover && (!p.end || now < p.end) && !p.extra && Number.isInteger(minutes) && minutes <= 1440 &&
      !p.usage?.some((item) => item.ref === ref));
    const service = terms.services ? field('service') : 'issue';
    const { from, remaining } = allowance(p, now, service);
    check(minutes > remaining && Number.isSafeInteger(terms.hourly) && terms.hourly > 0);
    p.extra = { service, minutes, ref, from, included: remaining, price: Math.ceil((minutes - remaining) * terms.hourly / 60) };
  } else if (action === 'discard' || action === 'authorise') {
    check(p.extra && (!p.end || now < p.end));

    if (action === 'authorise') {
      const { from, remaining } = allowance(p, now, p.extra.service ?? 'issue');
      check(from === p.extra.from && remaining === p.extra.included);
      p.usage ??= [];
      p.usage.push({ ...p.extra, at: now, evidence: field('evidence') });
    }

    p.extra = null;
  } else if (action === 'update-status') {
    const item = p.usage?.[Number(field('index'))];
    const status = field('status');
    check(item && (!p.end || now < p.end) &&
      (item.status === 'failed' ? status === 'reverted' : !item.status && ['applied', 'failed'].includes(status)));
    item.status = status;
    item.history ??= [];
    item.history.push({ status, at: now, reference: field('reference') });
  } else if (action === 'minutes') {
    check(p.handover && (!p.end || now < p.end));
    const service = terms.services ? field('service') : 'issue';
    const { from, remaining } = allowance(p, now, service);
    const minutes = Number(field('minutes'));
    const ref = field('ref');
    p.usage ??= [];
    check(!p.extra && Number.isSafeInteger(minutes) && minutes > 0 && minutes <= remaining && !p.usage.some((item) => item.ref === ref));
    p.usage.push({ service, from, included: minutes, ref, at: now });
  } else {
    throw new Error('Unknown project action');
  }

  check(form.size === names.size && [...names].every((name) => form.getAll(name).length === 1));
  p.revision++;
  p.updated = now;
  return p;
}

export async function releaseBinding(db, row, member, session) {
  const key = { _id: 'client-binding:' + member.binding, member: member.id };
  const other = await db.collection('opportunities').findOne({
    _id: { $ne: row._id }, 'project.member.binding': member.binding,
  }, { session, projection: { 'project.member.id': 1 } });

  if (other) {
    await db.collection('preferences').updateOne(key, { $set: { member: other.project.member.id } }, { session });
  } else {
    await db.collection('preferences').deleteOne(key, { session });
  }
}

export async function saveProject(db, actor, id, form) {
  check(actor && validSource(id) && id.startsWith('booking:'));

  await db.client.withSession((session) => session.withTransaction(async () => {
    const rows = db.collection('opportunities');
    const row = await rows.findOne({ _id: id }, { session });
    const project = applyProject(row, form, Date.now());

    const previous = [row.project?.member, ...(row.project?.readers || [])].filter(Boolean);
    const retained = [project.member, ...(project.readers || [])].filter(Boolean);

    for (const member of previous.filter((item) => !retained.some((entry) => entry.id === item.id))) {
      await releaseBinding(db, row, member, session);
    }

    if (project.terms.method === 'BACS' && ['start', 'handover'].includes(form.get('action'))) {
      const missing = settlement(row, await liveReport(db, session));
      check(!missing.includes('deposit'));

      if (form.get('action') === 'handover') {
        check(!missing.length);
        project.handover.reconciled = true;
      }
    } else if (form.get('action') === 'handover' && (liveConfigured() || process.env.VERCEL_ENV === 'production')) {
      check(liveConfigured() && !settlement(row, await liveReport(db, session)).length);
      project.handover.reconciled = true;
    }

    const result = await rows.updateOne({ _id: id }, { $set: { project: protectProject(db, id, project) } }, { session });
    check(result.modifiedCount === 1);

    await db.collection('audit').insertOne({
      actor, action: 'project-' + form.get('action'), reference: id, revision: project.revision,
      hash: project.hash, at: new Date(project.updated),
    }, { session });
  }, { timeoutMS: 10000 }));
}
