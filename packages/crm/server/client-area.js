import { randomBytes } from 'node:crypto';
import { check, day, digest } from './commercial.js';
import { invitationDigest } from './invitations.js';
import { paidProject } from './workspace-sync.js';
import { liveConfigured, liveReport } from './stripe-live.js';
import { portalDraft, projectTerms, projectVersion } from './live-project.js';
import { supportTag } from './usage.js';

export function clientMode(env = process.env) {
  return env.VERCEL_ENV === 'production' && env.PORTAL_LIVE === 'enabled' &&
    env.PORTAL_TEST_SIGNIN === 'disabled' && !env.PORTAL_TEST_PIN && !env.PORTAL_CEDAR_PIN;
}

export function available(row, now) {
  const p = row?.project;
  return Boolean(p && projectTerms(row)  && !p.revocation && p.hash === digest(p.terms) &&
    (!p.end || (p.revokeDue && now < Math.min(p.revokeDue, p.end + 60 * day))));
}

export async function persist(db, row, actor, action, session) {
  const project = row.project;
  const revision = project.revision++;
  project.updated = Date.now();
  const result = await db.collection('opportunities').updateOne(
    { _id: row._id, 'project.revision': revision }, { $set: { project } }, { session });
  check(result.modifiedCount === 1);
  await db.collection('audit').insertOne({
    actor, action, reference: row._id, revision: project.revision, at: new Date(),
  }, { session });
}

export async function issueCode(db, actor, id, form) {
  check(clientMode() && actor && liveConfigured() && form.size === 3 && form.get('confirm') === 'yes');
  const code = randomBytes(32).toString('hex');

  return db.client.withSession((session) => session.withTransaction(async () => {
    const row = await db.collection('opportunities').findOne({ _id: id }, { session });
    check(available(row, Date.now()) && projectVersion(row) === form.get('version') &&
      !row.project.member && paidProject(row, await liveReport(db, session)));
    const contact = await db.collection('contacts').findOne({ _id: row.contactId }, { session });
    check(contact?.email && contact.email === contact.email.toLowerCase() && form.get('action') === 'invite');
    row.project.invitation = {
      digest: invitationDigest(code), email: contact.email, expires: Date.now() + day, hash: row.project.hash,
    };
    await persist(db, row, actor, 'client-invited', session);
    return { email: contact.email, code };
  }));
}

export function canRedeem(row, grant, verified, now) {
  const invitation = row?.project?.invitation;
  return Boolean(invitation && available(row, now) && !row.project.member && !row.project.end &&
    invitation.hash === row.project.hash && invitation.digest === grant && invitation.expires > now &&
    verified.email === invitation.email && typeof verified.subject === 'string' && verified.subject.length > 0);
}

export function clientAccounts(db) {
  return {
    async redeem(grant, verified) {
      check(clientMode() && liveConfigured() && /^[a-f0-9]{64}$/.test(grant));
      return db.client.withSession((session) => session.withTransaction(async () => {
        const row = await db.collection('opportunities').findOne({ 'project.invitation.digest': grant }, { session });
        check(canRedeem(row, grant, verified, Date.now()) && paidProject(row, await liveReport(db, session)));
        const contact = await db.collection('contacts').findOne({ _id: row.contactId }, { session });
        check(contact?.email === verified.email);
        const member = {
          id: randomBytes(16).toString('hex'), email: verified.email,
          binding: digest([verified.issuer, verified.subject]), hash: row.project.hash,
        };
        await db.collection('preferences').insertOne({ _id: 'client-binding:' + member.binding, member: member.id }, { session });
        row.project.member = member;
        delete row.project.invitation;
        await persist(db, row, member.id, 'client-activated', session);
        return true;
      }));
    },
    async identity(issuer, subject) {
      const binding = digest([issuer, subject]);
      const row = await db.collection('opportunities').findOne({ 'project.member.binding': binding });
      const member = row?.project?.member;

      if (!member || member.hash !== row.project.hash || !available(row, Date.now())) {
        return null;
      }

      return { _id: member.id, issuer, subject, email: member.email, active: true, version: 1 };
    },
  };
}

export function clientView(row, member, now) {
  const p = row?.project;
  check(member && p?.member?.id === member && p.member.hash === p.hash && available(row, now));
  const data = portalDraft({ ...p, portalDraft: p.published || [] }, now);
  check(data);

  data.downloads = (p.downloads || []).filter((item) => item.member === member)
    .map(({ ref, label }) => ({ ref, label }));

  if (data.documentsOnly) {
    return data;
  }

  data.support = Boolean(p.handover);
  data.version = digest([member, projectVersion(row)]);
  data.requests = p.inputs.map(({ title, status, owner }) => ({ title, status, requested: owner !== 'William' && !p.ready && ['requested', 'rejected'].includes(status) }));
  data.messages = (p.tickets || []).filter((item) => item.client === member)
    .map(({ title, status, conversation }) => ({ title, status, conversation }));
  data.demo = p.sharedDemo || null;
  return data;
}

export function clientChange(row, member, form, now) {
  const view = clientView(row, member, now);
  check(!view.documentsOnly && view.version === form.get('version'));
  const p = structuredClone(row.project);
  const action = form.get('action');
  const index = form.get('index');
  const value = form.get('text')?.trim();
  check(value && value.length <= 500 && !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/u.test(value));
  check(form.size === (action === 'ticket' ? 3 : 4));

  if (action === 'input') {
    const item = p.inputs[index];
    check(/^\d+$/.test(index) && item && item.owner !== 'William' && !p.ready && ['requested', 'rejected'].includes(item.status));
    Object.assign(item, { status: 'received', owner: 'William', clientNote: value, at: now });
  } else if (action === 'ticket') {
    check(p.handover && (p.tickets || []).filter((t) => t.client && t.status !== 'closed').length < 20);
    p.tickets ??= [];
    p.tickets.push({ ref: 'Portal-' + randomBytes(8).toString('hex'), client: member, title: value,
      at: now, status: 'draft', tag: supportTag(value), due: p.responseHours ? now + p.responseHours * 3600000 : null });
  } else if (action === 'reply') {
    const ticket = p.tickets.filter((t) => t.client === member)[index];
    check(/^\d+$/.test(index) && ticket && ticket.status !== 'closed' && (ticket.conversation || []).length < 100);
    ticket.conversation ??= [];
    ticket.conversation.push({ author: 'Client', text: value, at: now });
    ticket.needsReview = true;
  } else if (action === 'decision') {
    check(p.sharedDemo && index === p.sharedDemo.hash && index === p.milestones.at(-1).hash &&
      !p.sharedDemo.decision && !p.finalAccepted && ['Approve', 'Request changes'].includes(value));
    p.sharedDemo.decision = { value, at: now, member };
    p.decisions ??= [];
    p.decisions.push(p.sharedDemo);
  } else {
    throw new Error('Invalid submission');
  }

  return p;
}

// The request-time check still denies access if the scheduler is delayed.
export async function expireClientAccess(db, env = process.env, now = Date.now()) {
  if (!clientMode(env)) {
    return;
  }

  const rows = db.collection('opportunities');
  const due = {
    'project.end': { $type: 'number', $lte: now },
    $or: [{ 'project.member.id': { $exists: true } }, { 'project.invitation.digest': { $exists: true } }],
    $and: [{ $or: [
      { 'project.revokeDue': { $type: 'number', $lte: now } },
      { 'project.end': { $type: 'number', $lte: now - 60 * day } },
    ] }],
  };

  for await (const item of rows.find(due, { projection: { _id: 1 } }).limit(20)) {
    await db.client.withSession((session) => session.withTransaction(async () => {
      const row = await rows.findOne({ _id: item._id, ...due }, { session });

      if (!row) {
        return;
      }

      const p = row.project;
      const member = p.member;

      if (member) {
        await db.collection('preferences').deleteOne({
          _id: 'client-binding:' + member.binding, member: member.id,
        }, { session });
      }

      delete p.member;
      delete p.invitation;
      delete p.published;
      delete p.sharedDemo;
      p.portalExpiredAt = now;
      await persist(db, row, 'scheduler', 'client-access-expired', session);
    }));
  }
}

export async function submitClient(db, member, form) {
  check(member);
  await db.client.withSession((session) => session.withTransaction(async () => {
    const row = await db.collection('opportunities').findOne({ 'project.member.id': member }, { session });
    row.project = clientChange(row, member, form, Date.now());
    await persist(db, row, member, 'client-' + form.get('action'), session);
  }));
}
