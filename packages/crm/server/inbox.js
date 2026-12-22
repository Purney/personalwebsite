export function opportunitiesFor(db, directory = false) {
  return db.collection('opportunities').aggregate([
      { $sort: { updatedAt: -1 } },
      ...(directory ? [] : [{ $limit: 50 }]),
      { $lookup: { from: 'contacts', localField: 'contactId', foreignField: '_id', as: 'contact' } },
      { $project: {
        contactId: 1, projectName: 1, outcome: 1, salesHold: 1, 'sales.stage': 1, 'sales.attendance': 1, 'sales.optedOut': 1,
        manual: 1, parentSource: 1, updatedAt: 1, createdAt: 1, 'project.terms.customer': 1,
        'quote.id': 1, 'quote.contact': 1, 'quote.hold': 1, 'quote.approval.hash': 1, 'quote.signature.hash': 1,
        'quote.versions': { $slice: [{ $ifNull: ['$quote.versions', []] }, -1] },
        'project.hash': 1, 'project.ready': 1, 'project.end': 1, 'project.revocation': 1, 'project.member.id': 1,
        'project.member.suspended': 1, 'project.invitation.expires': 1, 'project.inputs.status': 1,
        'project.handover.at': 1, 'project.finalAccepted': 1, 'project.plan.hours': 1, 'project.tasks.blocking': 1,
        'project.tasks.done': 1, 'project.milestones.version': 1, 'project.tickets.status': 1,
        'project.sharedDemo.hash': 1, 'project.sharedDemo.decision.value': 1,
        name: { $first: '$contact.name' }, company: { $first: '$contact.suppliedCompany' },
        email: { $first: '$contact.email' }, status: 1, prepared: 1, review: 1, kind: 1, start: 1, briefReminder: 1,
      } },
    ]).toArray();
}

export async function workspace(db) {
  const [opportunities, unread, preferences, pending, failed] = await Promise.all([
    opportunitiesFor(db),
    db.collection('inbox').find({ read: false }).sort({ createdAt: -1 }).limit(50).toArray(),
    db.collection('preferences').findOne({ _id: 'owner' }),
    db.collection('inbox').countDocuments({ mail: 'pending' }),
    db.collection('inbox').countDocuments({ mail: 'review' }),
  ]);
  const activities = await db.collection('activities').find(
    { source: { $in: opportunities.map((item) => item._id) } },
    { projection: { source: 1, type: 1, order: 1, start: 1, receivedAt: 1 } }
  ).sort({ order: -1 }).toArray();

  return {
    opportunities, unread, activities, email: preferences?.email === true, pending, failed,
    reviewFailed: preferences?.reviewMail === 'review',
  };
}

export async function changeInbox(db, actor, action, value) {
  if (action !== 'read' && action !== 'email') {
    return false;
  }

  if (action === 'read' && (typeof value !== 'string' ||
      !/^(booking|enquiry):[0-9a-f]{32}:\d{1,6}:(confirmed|cancelled|prepared|enquiry)$/.test(value))) {
    return false;
  }

  if (action === 'email' && !['on', 'off'].includes(value)) {
    return false;
  }

  return db.client.withSession((session) => session.withTransaction(async () => {
    if (action === 'read') {
      const result = await db.collection('inbox').updateOne(
        { _id: value, read: false }, { $set: { read: true } }, { session }
      );

      if (!result.modifiedCount) {
        return false;
      }
    } else {
      await db.collection('preferences').updateOne(
        { _id: 'owner' }, { $set: { email: value === 'on' } }, { session, upsert: true }
      );

      if (value === 'off') {
        await db.collection('inbox').updateMany(
          { mail: 'pending' }, { $set: { mail: 'off' } }, { session }
        );
      }
    }

    await db.collection('audit').insertOne({ actor, action, reference: value, at: new Date() }, { session });

    return true;
  }));
}

export async function notifyBrief(db, send, now = new Date()) {
  const settings = await db.collection('preferences').findOne({ _id: 'owner' });

  if (settings?.email !== true) {
    return false;
  }

  const calls = db.collection('opportunities');
  const eligible = {
    _id: /^booking:[0-9a-f]{32}$/, status: 'confirmed', start: { $gt: now },
    outcome: { $ne: 'unsuccessful' }, 'briefReminder.state': 'pending', 'briefReminder.due': { $lte: now },
  };
  const claimed = await calls.findOneAndUpdate(eligible, {
    $set: { 'briefReminder.state': 'review', 'briefReminder.at': now },
  }, { sort: { start: 1 }, returnDocument: 'after', projection: { _id: 1, start: 1 } });

  if (!claimed) {
    return false;
  }

  const check = {
    _id: claimed._id, start: claimed.start, status: 'confirmed', outcome: { $ne: 'unsuccessful' },
    'briefReminder.state': 'review', 'briefReminder.at': now,
  };

  if (!await calls.findOne(check, { projection: { _id: 1 } }) ||
      !await db.collection('preferences').findOne({ _id: 'owner', email: true })) {
    return false;
  }

  await send('hello@william-purnell.com', 'Review your upcoming call',
    'Your private call brief is ready. Sign in to review your questions and pricing.\n\nhttps://www.william-purnell.com/crm?brief=' + claimed._id);
  await calls.updateOne(check, { $set: { 'briefReminder.state': 'sent' } });

  return true;
}

// Claim once. If the provider result is ambiguous, require reconciliation instead of sending twice.
export async function notifyOwner(db, send) {
  const inbox = db.collection('inbox');
  const settings = await db.collection('preferences').findOne({ _id: 'owner' });

  if (settings?.email !== true) {
    return false;
  }

  const entry = await inbox.findOneAndUpdate(
    { mail: 'pending', retryAt: { $lte: new Date() } },
    { $set: { mail: 'review' }, $inc: { attempts: 1 } },
    { sort: { createdAt: 1 }, returnDocument: 'after' }
  );

  if (!entry) {
    return false;
  }

  await send('hello@william-purnell.com', 'New CRM activity',
    'A new item is ready for review. Sign in at https://www.william-purnell.com/crm');
  await inbox.updateOne({ _id: entry._id, mail: 'review' }, { $set: { mail: 'sent' } });

  return true;
}
