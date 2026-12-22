import { createHmac, randomBytes } from 'node:crypto';
import { qualification } from './qualification.js';

const endpoint = 'https://william-purnell-crm.vercel.app/api/events';

export function syncEnabled() {
  return process.env.CRM_SYNC_ENABLED === 'true' &&
    process.env.CRM_SYNC_SECRET?.length >= 32 &&
    process.env.VERCEL_ENV === 'production';
}

function eventFor(call, type) {
  return {
    id: call.id, type, kind: call.kind, revision: call.revision,
    start: Number(call.starts_at),
    ...(call.questions ? { questions: call.questions, quiet: call.quiet } : {}),
  };
}

// Queue scheduling metadata and allowlisted preparation choices with the original write.
// Names and email addresses remain in the original booking until delivery.
export function queueChange(update, call, type = call.state, answers = null) {
  if (call.crmEligible !== true || !syncEnabled() || !['confirmed', 'cancelled', 'prepared'].includes(type)) {
    return update;
  }

  const event = eventFor(call, type);

  if (type === 'prepared' && answers) {
    event.qualification = qualification(call.kind, answers);
  }

  if (!call.crmSent?.includes(type + ':' + call.revision)) {
    update.$addToSet = { ...update.$addToSet, crmPending: event };
  }

  return update;
}

export async function queueEnquiry(db, { name, email, kind }) {
  if (!syncEnabled() || process.env.CRM_ENQUIRIES_ENABLED !== 'true') {
    return;
  }

  const id = randomBytes(16).toString('hex');

  await db.collection('crm_enquiries').insertOne({
    _id: id, guest: { name, email, company: '' },
    crmPending: [{ id, kind, type: 'enquiry', start: null, revision: 1 }],
    expiresAt: new Date(Date.now() + 30 * 86400000),
  });
}

export function signedDelivery(event, secret, timestamp = Date.now()) {
  const body = JSON.stringify(event);
  const signature = createHmac('sha256', secret).update(timestamp + '.' + body).digest('hex');

  return {
    method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(3500),
    headers: { 'content-type': 'application/json', 'x-crm-time': String(timestamp), 'x-crm-signature': signature },
  };
}

export async function flushOutbox(db, deliver = fetch, bookingId = null) {
  if (!syncEnabled()) {
    return;
  }

  const now = new Date();

  for (const name of bookingId ? ['discovery_calls'] : ['discovery_calls', 'crm_enquiries']) {
    if (name === 'crm_enquiries' && process.env.CRM_ENQUIRIES_ENABLED !== 'true') {
      continue;
    }

    const collection = db.collection(name);
    const due = {
      'crmPending.0': { $exists: true },
      $or: [{ crmRetryAt: null }, { crmRetryAt: { $lte: now } }],
    };

    if (name === 'crm_enquiries') {
      due.expiresAt = { $gt: now };
    } else {
      due.crmEligible = true;

      if (bookingId) {
        due._id = bookingId;
      }
    }

    const rows = await collection.find(due, {
      projection: { crmPending: 1, crmAttempts: 1, 'guest.name': 1, 'guest.company': 1, 'guest.email': 1 },
    }).limit(4).toArray();

    await Promise.all(rows.map(async (row) => {
      const change = row.crmPending[0];
      const event = { ...change, name: row.guest.name, email: row.guest.email, company: row.guest.company || '' };
      const selector = { _id: row._id, 'crmPending.0': change };

      try {
        const response = await deliver(endpoint, signedDelivery(event, process.env.CRM_SYNC_SECRET));

        if (response.status !== 204) {
          throw new Error('CRM unavailable');
        }

        if (name === 'crm_enquiries') {
          await collection.deleteOne(selector);
        } else {
          await collection.updateOne(selector, {
            $pull: { crmPending: change },
            $addToSet: { crmSent: change.type + ':' + change.revision },
            $unset: { crmAttempts: '', crmRetryAt: '' },
          });
        }
      } catch {
        const attempts = (row.crmAttempts || 0) + 1;
        const delay = Math.min(60, 2 ** attempts) * 60000;
        await collection.updateOne(selector, {
          $set: { crmAttempts: attempts, crmRetryAt: new Date(Date.now() + delay) },
        });

        if (attempts === 5 || attempts % 24 === 0) {
          console.error('CRM delivery queue requires review', name, attempts);
        }
      }
    }));
  }
}
