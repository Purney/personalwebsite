import { billingDue } from './bacs.js';
import { createHash } from 'node:crypto';
import { actions, applyAction, initialiseSales, manualReply, moveSales, pauseSales, pending, stages } from './tasks.js';
import { validSource } from './live-research.js';

function emailKey(email) {
  return createHash('sha256').update('email:' + email).digest('hex');
}

function version(row) {
  return [row.order, row.retentionVersion || 0, row.salesVersion || 0].join('-');
}

export function salesView(row, now = Date.now()) {
  const lead = structuredClone(row.sales || initialiseSales(row, Number(row.createdAt)));
  const paused = row.salesHold || row.status === 'cancelled' || row.outcome === 'unsuccessful' ||
    row.outcome === 'client' || lead.optedOut;
  const options = paused ? {} : actions(lead, now);
  delete options.rebook;

  const quote = row.quote?.versions.at(-1);

  if (quote?.terms.signing === 'manual' && row.quote.signature?.hash !== quote.hash) {
    delete options.won;
  }

  if (!paused && !['lost', 'won'].includes(lead.stage)) {
    options.reply = 'Record reply';
  }

  if (row.review) {
    delete options.follow;
    delete options.approve;

    if (!paused) {
      options.verify = 'Confirm identity without merging';
    }
  }

  if (row.status === 'confirmed' && Number(row.start) > now) {
    delete options.lost;
    delete options.dormant;
  }

  if (!lead.optedOut && row.salesHold !== 'Opted out') {
    options.optout = 'Record opt-out';
  }

  if (!paused && lead.stage === 'dormant') {
    options.resume = 'Reactivate for review';
  }

  if (row.salesHold === 'New booking' && row.status !== 'cancelled' && !row.review &&
      !['client', 'unsuccessful'].includes(row.outcome)) {
    options.resume = 'Resume after checking the new booking';
  }

  if (row.status !== 'cancelled' && !row.salesHold && !lead.optedOut && row.outcome === 'open' &&
      ['lost', 'won'].includes(lead.stage)) {
    options.resume = 'Restart review';
  }

  const tasks = paused ? [] : pending(lead);
  const label = row.salesHold || (row.status === 'cancelled' ? 'Cancelled' :
    row.outcome === 'client' ? 'Paying client' : row.outcome === 'unsuccessful' ? 'Lost' :
      lead.attendance === 'missed' && lead.stage === 'booked' ? 'Missed call' : stages[lead.stage]);

  return {
    label, options, tasks, lead, version: version(row),
    draft: paused || row.review ? null : lead.draft,
    due: Boolean(tasks[0]?.due <= now || (!paused && !row.review && lead.draft && !lead.draft.approved)),
  };
}

// The matching lock is shared with booking ingestion. Scope opt-outs to the address across duplicate records.
async function holdLinked(db, email, exclude, reason, session) {
  const people = await db.collection('contacts').find({ email }, { projection: { _id: 1 }, session }).toArray();
  const filter = { contactId: { $in: people.map((item) => item._id) } };

  if (exclude) {
    filter._id = { $ne: exclude };
    filter.parentSource = { $exists: false };
    filter.salesHold = { $ne: 'Opted out' };
    filter.outcome = { $nin: ['client', 'unsuccessful'] };
    filter.status = { $ne: 'cancelled' };
    filter.$or = [{ start: null }, { start: { $lte: new Date() } }];
  }

  await db.collection('opportunities').updateMany(filter, {
    $set: { salesHold: reason },
    $unset: { 'sales.draft': '' },
    $inc: { salesVersion: 1 },
  }, { session });
}

export async function initialHold(db, event, session) {
  const lock = await db.collection('match_locks').findOne({ _id: emailKey(event.email) }, { session });

  if (lock?.optedOut) {
    return 'Opted out';
  }

  if (event.type === 'confirmed' && event.start > new Date()) {
    await holdLinked(db, event.email, event.source, 'New booking', session);
  }

  return null;
}

export function salesChange(row, event, now) {
  if (event.type === 'prepared') {
    return {};
  }

  const lead = row.sales || initialiseSales(row, Number(row.createdAt));

  if (event.type === 'cancelled') {
    pauseSales(lead, now, 'Appointment cancelled');
  } else if (event.type === 'confirmed' && !['won', 'lost'].includes(lead.stage)) {
    moveSales(lead, Number(event.start), now);
  }

  return { sales: lead, salesVersion: (row.salesVersion || 0) + 1 };
}

export async function salesAction(db, actor, id, submitted, action) {
  if (!validSource(id)) {
    return false;
  }

  return db.client.withSession((session) => session.withTransaction(async () => {
    const records = db.collection('opportunities');
    const row = await records.findOne({ _id: id }, { session });
    const now = Date.now();

    if (!row || version(row) !== submitted) {
      return false;
    }

    const { lead, options } = salesView(row, now);

    if (!Object.hasOwn(options, action)) {
      return false;
    }

    const person = await db.collection('contacts').findOne({ _id: row.contactId }, { session });

    if (!person) {
      return false;
    }

    const set = {};
    const inc = { salesVersion: 1 };

    if (action === 'optout') {
      await db.collection('match_locks').updateOne({ _id: emailKey(person.email) }, {
        $set: { optedOut: true }, $inc: { version: 1 },
      }, { session, upsert: true });
      await holdLinked(db, person.email, null, 'Opted out', session);
    } else {
      if (action === 'verify') {
        set.review = false;
        lead.history.push({ at: now, label: 'Owner verified the attendee for this opportunity' });
      } else if (action === 'reply') {
        manualReply(lead, now);
        set.lastContact = new Date(now);
      } else if (action === 'resume') {
        const fresh = initialiseSales(row, now);
        pauseSales(lead, now, 'Owner restarted review');
        fresh.history = [...lead.history, ...fresh.history];
        fresh.approvals = lead.approvals;
        fresh.draftCount = lead.draftCount;
        Object.assign(lead, fresh);
        set.salesHold = null;
      } else {
        lead.attendee = person.name;
        applyAction(lead, action, now);
        lead.attendee = '';

        if (action === 'attended') {
          set.lastContact = new Date(Math.max(+row.start, Number(row.lastContact || 0)));
        }

        if (action === 'won' || action === 'lost') {
          set.outcome = action === 'won' ? 'client' : 'unsuccessful';
        }
      }

      if (set.lastContact || set.outcome) {
        inc.retentionVersion = 1;
      }

      set.sales = lead;
      await records.updateOne({ _id: id }, { $set: set, $inc: inc }, { session });
    }

    await db.collection('audit').insertOne({
      actor, action: 'pipeline-' + action, reference: id, at: new Date(now),
    }, { session });

    return true;
  }));
}

export function projectReviewDue(project, now) {
  if (!project) {
    return false;
  }

  if (project.end && project.end <= now) {
    return !project.exit || (project.revokeDue <= now && !project.revocation);
  }

  return project.deployment?.health === 'down' || project.deployment?.observed === 'down' ||
    !!project.usage?.some((item) => item.status === 'failed') ||
    !!project.inputs?.some((item) => !['approved', 'waived'].includes(item.status) && item.due <= now) ||
    !!project.tasks?.some((item) => !item.done && item.due <= now) ||
    !!project.tickets?.some((item) => item.escalated || item.needsReview || item.status === 'draft' ||
      (item.status === 'open' && !item.replies?.length && item.due <= now)) ||
    (!project.review && project.reviewDue <= now) ||
    (!project.finalAccepted && !!project.ready?.target && project.ready.target <= now);
}

export async function dailyReviews(db, send, now = new Date()) {
  const stamp = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  });
  const parts = Object.fromEntries(stamp.formatToParts(now).map(({ type, value }) => [type, value]));
  const date = [parts.year, parts.month, parts.day].join('-');
  const settings = db.collection('preferences');
  const ready = { _id: 'owner', email: true, reviewDate: { $ne: date } };

  if (Number(parts.hour) < 8 || !await settings.findOne(ready)) {
    return false;
  }

  const billing = await billingDue(db, date);
  const cursor = db.collection('opportunities').find({
    status: { $ne: 'cancelled' }, outcome: { $ne: 'unsuccessful' }, salesHold: null,
  }, { projection: {
    sales: 1, review: 1, kind: 1, start: 1, createdAt: 1, status: 1, outcome: 1,
    'project.deployment.observed': 1,
    'project.deployment.health': 1, 'project.usage.status': 1, 'project.inputs.status': 1, 'project.inputs.due': 1,
    'project.tasks.done': 1, 'project.tasks.due': 1, 'project.tickets.status': 1, 'project.tickets.due': 1,
    'project.tickets.needsReview': 1,
    'project.tickets.escalated': 1,
    'project.tickets.replies.at': 1, 'project.review.at': 1, 'project.reviewDue': 1, 'project.ready.target': 1,
    'project.finalAccepted.at': 1, 'project.end': 1, 'project.exit.at': 1, 'project.revokeDue': 1, 'project.revocation.at': 1,
  } });

  let due = billing;

  if (!due) {
    for await (const row of cursor) {
      if (row.outcome === 'client' ? projectReviewDue(row.project, +now) : salesView(row, +now).due) {
        due = true;
        break;
      }
    }
  }

  if (!due) {
    return false;
  }

  const claim = await settings.updateOne(ready, { $set: { reviewDate: date, reviewMail: 'review' } });

  if (!claim.modifiedCount) {
    return false;
  }

  await send('hello@william-purnell.com', 'Your CRM reviews are due',
    'Review your sales and client actions in the private CRM.\n\nSales reviews\nhttps://www.william-purnell.com/crm#reviews' +
    '\n\nProjects and support\nhttps://www.william-purnell.com/crm?report=overview#projects' +
    (billing ? '\n\nInvoices to review\nhttps://www.william-purnell.com/crm?report=payments' : ''));
  await settings.updateOne({ _id: 'owner', reviewDate: date }, { $set: { reviewMail: 'sent' } });

  return true;
}
