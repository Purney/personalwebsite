import { clientTicket, protectProject } from './private-fields.js';
import { randomBytes } from 'node:crypto';
import { check, day, digest } from './commercial.js';
import { activationKey, invitationDigest } from './invitations.js';
import { paidProject } from './workspace-sync.js';
import { liveConfigured, liveReport } from './stripe-live.js';
import { maintenanceView } from './maintenance.js';
import { allowance, applyProject, portalDraft, projectTerms, projectVersion, releaseBinding } from './live-project.js';
import { supportTag } from './usage.js';

export function clientMode(env = process.env) {
  return env.VERCEL_ENV === 'production' && env.PORTAL_LIVE === 'enabled' &&
    env.PORTAL_TEST_SIGNIN === 'disabled' && !env.PORTAL_PREVIEW && !env.PORTAL_TEST_PIN && !env.PORTAL_CEDAR_PIN;
}

export function available(row, now) {
  const p = row?.project;
  return Boolean(p && projectTerms(row) && !p.revocation && p.hash === digest(p.terms) &&
    (!p.end || (p.revokeDue && now < Math.min(p.revokeDue, p.end + 60 * day))));
}

export async function persist(db, row, actor, action, session) {
  const project = row.project;
  const revision = project.revision++;
  project.updated = Date.now();
  const result = await db.collection('opportunities').updateOne(
    { _id: row._id, 'project.revision': revision }, { $set: { project: protectProject(db, row._id, project) } }, { session });
  check(result.modifiedCount === 1);
  await db.collection('audit').insertOne({
    actor, action, reference: row._id, revision: project.revision, at: new Date(),
  }, { session });
}

export function members(project) {
  return project?.member ? [project.member, ...(project.readers || [])] : [];
}

export function memberQuery(id) {
  check(typeof id === 'string' && id);
  return { $or: [{ 'project.member.id': id }, { 'project.readers.id': id }] };
}

export async function existingLogin(db, row, session) {
  if (!clientMode() || process.env.PORTAL_NATIVE_LIVE !== 'enabled' || row.project?.member || !row.contactId) {
    return null;
  }

  const contact = await db.collection('contacts').findOne({ _id: row.contactId }, { session });

  if (!contact?.email) {
    return null;
  }

  const candidates = db.collection('opportunities').find({
    contactId: row.contactId, 'project.member.email': contact.email, _id: { $ne: row._id },
  }, { session });

  for await (const candidate of candidates) {
    const member = candidate.project.member;

    if (!member.suspended && member.binding && member.hash === candidate.project.hash && available(candidate, Date.now())) {
      return member;
    }
  }

  return null;
}

export async function grantExisting(db, actor, id, form) {
  check(actor && liveConfigured() && form.size === 5 && form.get('action') === 'grant-existing' &&
    form.get('confirmed') === 'yes');

  await db.client.withSession((session) => session.withTransaction(async () => {
    const records = db.collection('opportunities');
    const row = await records.findOne({ _id: id }, { session });
    check(row && projectVersion(row) === form.get('version') && !row.project?.invitation);
    const login = await existingLogin(db, row, session);
    check(login && login.id === form.get('login') && login.email === form.get('email'));
    const start = !row.project;

    if (start) {
      row.project = applyProject(row, new URLSearchParams({
        action: 'start', confirmed: 'yes', version: form.get('version'),
      }), Date.now());
    }

    check(available(row, Date.now()) && paidProject(row, await liveReport(db, session)));
    const linked = await db.collection('preferences').updateOne({
      _id: 'client-binding:' + login.binding,
    }, { $inc: { grants: 1 } }, { session });
    check(linked.matchedCount === 1);
    row.project.member = {
      id: randomBytes(16).toString('hex'), binding: login.binding, email: login.email,
      hash: row.project.hash, activated: Date.now(),
    };
    const result = await records.updateOne(start ? { _id: id, project: null } :
      { _id: id, 'project.revision': row.project.revision }, {
      $set: { project: { ...row.project, revision: row.project.revision + 1 } },
    }, { session });
    check(result.modifiedCount === 1);
    await db.collection('audit').insertOne({
      actor, action: 'client-project-granted', reference: id, at: new Date(),
    }, { session });
  }));
}

export async function issueCode(db, actor, id, form) {
  const reader = form.has('reader');
  const emailDelivery = form.get('delivery') === 'email';
  const reminder = form.get('reminder') === 'yes';
  const start = form.get('onboard') === 'yes';
  const approved = form.get('recipient');
  const recovery = form.get('recovery');
  const verified = form.get('callback') === 'yes';
  check(!form.has('recovery') || (recovery && verified && !start && !reminder &&
    process.env.PORTAL_NATIVE_LIVE === 'enabled'));
  check(clientMode() && actor && liveConfigured() && form.get('confirm') === 'yes' &&
    form.size === 3 + Number(reader) + Number(emailDelivery) + Number(reminder) + Number(start) +
      Number(Boolean(approved)) + (recovery ? 2 : 0) &&
    (!start || (!reader && emailDelivery)) && (!emailDelivery || reader || approved) &&
    (!reminder || emailDelivery) && (!emailDelivery ||
      (process.env.PORTAL_MAIL === 'enabled' && process.env.CRM_MAILGUN_KEY)));

  const code = randomBytes(16).toString('base64url');

  return db.client.withSession((session) => session.withTransaction(async () => {
    const row = await db.collection('opportunities').findOne({ _id: id }, { session });
    check(row && projectVersion(row) === form.get('version') && Boolean(row.project) !== start);

    if (start) {
      row.project = applyProject(row, new URLSearchParams({
        action: 'start', confirmed: 'yes', version: form.get('version'),
      }), Date.now());
    }

    const target = recovery && members(row.project).find((item) => item.id === recovery);
    check(reader || recovery || !await existingLogin(db, row, session));
    check(!recovery || (target?.suspended && reader === (target !== row.project.member)));
    check(available(row, Date.now()) && !row.project.end && (target || Boolean(row.project.member) === reader) &&
      paidProject(row, await liveReport(db, session)));

    const contact = await db.collection('contacts').findOne({ _id: row.contactId }, { session });
    check(contact?.email && contact.email === contact.email.toLowerCase() && form.get('action') === 'invite');
    check(!reader || contact.email === row.project.member.email);

    const email = reader ? form.get('reader').trim().toLowerCase() : contact.email;
    check(!approved || approved === email);
    check(email.length <= 254 && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email) &&
      (target ? target.email === email : members(row.project).length < 10 &&
        !members(row.project).some((item) => item.email === email)));

    row.project.invitation = {
      digest: invitationDigest(code), email, expires: Date.now() + day, hash: row.project.hash,
      ...(emailDelivery ? { linkDigest: invitationDigest(activationKey(code)) } : {}),
      ...(emailDelivery && !target ? { directSetup: true } : {}),
      role: reader ? 'reader' : 'primary', approvedBy: actor, issued: Date.now(),
      reminder, delivery: emailDelivery ? 'pending' : 'manual',
      ...(target ? { recovery, callbackVerified: Date.now() } : {}),
    };

    if (start) {
      const result = await db.collection('opportunities').updateOne({
        _id: id, project: null,
      }, { $set: { project: row.project } }, { session });
      check(result.modifiedCount === 1);
      await db.collection('audit').insertOne({
        actor, action: 'client-onboarded', reference: id, revision: row.project.revision, at: new Date(),
      }, { session });
    } else {
      await persist(db, row, actor, target ? 'recovery-approved' : 'client-invited', session);
    }

    return { email, code };
  }));
}

export function canRedeem(row, grant, verified, now) {
  const invitation = row?.project?.invitation;
  const target = invitation?.recovery && members(row.project).find((item) => item.id === invitation.recovery);
  const allowed = invitation?.recovery
    ? target?.suspended && invitation.callbackVerified && target.email === invitation.email &&
      (target !== row.project.member) === (invitation.role === 'reader')
    : invitation && Boolean(row.project.member) === (invitation.role === 'reader') &&
      !members(row.project).some((item) => item.email === invitation.email);
  return Boolean(allowed && available(row, now) && !row.project.end &&
    invitation.hash === row.project.hash && invitation.digest === grant && invitation.expires > now &&
    verified.email === invitation.email && typeof verified.subject === 'string' && verified.subject.length > 0);
}

export async function accessibleProjects(db, binding, now = Date.now()) {
  check(typeof binding === 'string' && /^[a-f0-9]{64}$/.test(binding));
  const rows = db.collection('opportunities').find({
    $or: [{ 'project.member.binding': binding }, { 'project.readers.binding': binding }],
  }).sort({ _id: 1 });
  const projects = [];

  for await (const row of rows) {
    const member = members(row.project).find((item) => item.binding === binding);

    if (member && !member.suspended && member.hash === row.project.hash && available(row, now)) {
      projects.push({ row, member });
    }
  }

  return projects;
}

export function clientAccounts(db) {
  return {
    async resolveLink(linkDigest) {
      check(clientMode() && liveConfigured() && typeof linkDigest === 'string' && /^[a-f0-9]{64}$/.test(linkDigest));
      const row = await db.collection('opportunities').findOne({ 'project.invitation.linkDigest': linkDigest },
        { projection: { 'project.invitation': 1 } });
      const invitation = row?.project?.invitation;
      check(invitation);

      return {
        grant: invitation.digest, name: invitation.email,
        direct: invitation.directSetup === true && !invitation.recovery && !invitation.callbackVerified,
      };
    },

    async invited(grant, email) {
      check(clientMode() && liveConfigured());
      const row = await db.collection('opportunities').findOne({ 'project.invitation.digest': grant });
      return canRedeem(row, grant, { email, subject: 'pending' }, Date.now()) &&
        paidProject(row, await liveReport(db));
    },

    async redeem(grant, verified) {
      check(clientMode() && liveConfigured() && /^[a-f0-9]{64}$/.test(grant));
      return db.client.withSession((session) => session.withTransaction(async () => {
        const row = await db.collection('opportunities').findOne({ 'project.invitation.digest': grant }, { session });
        check(canRedeem(row, grant, verified, Date.now()) && paidProject(row, await liveReport(db, session)));
        const contact = await db.collection('contacts').findOne({ _id: row.contactId }, { session });
        const reader = row.project.invitation.role === 'reader';
        check(contact?.email === (reader ? row.project.member.email : verified.email));
        const recovery = row.project.invitation.recovery;
        const member = {
          id: recovery || randomBytes(16).toString('hex'), email: verified.email,
          binding: digest([verified.issuer, verified.subject]), hash: row.project.hash, activated: Date.now(),
        };
        await db.collection('preferences').insertOne({ _id: 'client-binding:' + member.binding, member: member.id }, { session });
        if (recovery) {
          check(verified.issuer === 'https://www.william-purnell.com/portal/device');
          const target = members(row.project).find((item) => item.id === recovery);
          await db.collection('preferences').deleteOne({
            _id: 'client-binding:' + target.binding, member: recovery,
          }, { session });
          Object.assign(target, member);
          delete target.suspended;
        } else if (reader) {
          row.project.readers ??= [];
          row.project.readers.push(member);
        } else {
          row.project.member = member;
        }

        delete row.project.invitation;
        await persist(db, row, member.id, 'client-activated', session);
        return true;
      }));
    },

    async recordLogin(id, method) {
      const row = await db.collection('opportunities').findOne(memberQuery(id));
      check(row && members(row.project).some((item) => item.id === id));
      await db.collection('audit').insertOne({
        actor: id, action: 'client-login-' + method, reference: row._id, at: new Date(),
      });
    },

    async identity(issuer, subject) {
      const binding = digest([issuer, subject]);
      const [first] = await accessibleProjects(db, binding);
      const member = first?.member;

      if (!member) {
        return null;
      }

      return { _id: member.id, issuer, subject, email: member.email, active: true, version: 1 };
    },
  };
}

export function clientView(row, member, now) {
  const p = row?.project;
  const person = members(p).find((item) => item.id === member);
  check(member && person && !person.suspended && person.hash === p.hash && available(row, now));
  const data = portalDraft({ ...p, portalDraft: p.published || [] }, now);
  check(data);

  if (person !== p.member) {
    return { ...data, reader: true, downloads: [], requests: [], messages: [] };
  }

  data.downloads = (p.downloads || []).filter((item) => item.member === member)
    .map(({ ref, label }) => ({ ref, label }));

  if (data.documentsOnly) {
    return data;
  }

  data.support = Boolean(p.handover);

  if (p.terms.plan) {
    data.maintenance = maintenanceView(p, now, allowance);
  }

  data.company = p.terms.customer;
  data.inDelivery = Boolean(p.ready);
  data.version = digest([member, projectVersion(row)]);
  data.requests = p.inputs.map(({ title, status, owner }) => ({ title, status, requested: owner !== 'William' && !p.ready && ['requested', 'rejected'].includes(status) }));
  data.messages = (p.tickets || []).filter((item) => item.client === member)
    .map((item) => clientTicket(row._id, item));
  data.demo = p.sharedDemo || null;
  return data;
}

export function clientChange(row, member, form, now) {
  const view = clientView(row, member, now);
  check(!view.reader && !view.documentsOnly && view.version === form.get('version'));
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
      for (const member of members(p)) {
        await releaseBinding(db, row, member, session);
      }

      delete p.member;
      delete p.readers;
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
    const row = await db.collection('opportunities').findOne(memberQuery(member), { session });
    row.project = clientChange(row, member, form, Date.now());
    await persist(db, row, member, 'client-' + form.get('action'), session);
  }));
}
