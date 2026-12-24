import { createHmac } from 'node:crypto';

const readWrite = ['find', 'insert', 'update'];
const mutable = [...readWrite, 'remove'];
const indexed = [...mutable, 'createIndex'];
const indexedWrites = [...readWrite, 'createIndex'];

export const permissions = {
  booking: {
    discovery_calls: indexed,
    discovery_locks: readWrite,
    discovery_limits: indexedWrites,
    crm_enquiries: indexed,
  },
  crm: {
    identities: ['find'],
    sessions: mutable,
    login_attempts: mutable,
    login_limits: mutable,
  },
  records: {
    companies: ['find', 'insert'],
    contacts: ['find', 'insert'],
    activities: ['find', 'insert'],
    audit: ['insert'],
    preferences: readWrite,
    inbox: readWrite,
    opportunities: readWrite,
    match_locks: readWrite,
  },
  portal: {
    device_live: indexed,
    device_flows: indexed,
    device_audit: ['insert', 'createIndex'],
  },
};

export function requireSecureTransport(client, production = false) {
  const options = client.options;

  if (production && options.srvHost !== 'bookings.ndxbjqn.mongodb.net') {
    throw new Error('Unexpected production database host');
  }

  if (options.tls !== true || options.tlsInsecure || options.tlsAllowInvalidHostnames ||
      options.tlsAllowInvalidCertificates || options.tlsDisableCertificateRevocationCheck ||
      options.tlsDisableOCSPEndpointCheck || options.rejectUnauthorized === false) {
    throw new Error('Strict TLS required');
  }
}

// Check the authenticated connection itself. Never print server replies or connection strings.
export async function checkAccess(db, service) {
  const response = await db.command({ connectionStatus: 1, showPrivileges: true }, { timeoutMS: 5000 });
  const grants = response.authInfo?.authenticatedUserPrivileges;
  const expected = permissions[service];

  if (!expected || !grants?.length) {
    return 'unknown';
  }

  const allowed = new Map();

  for (const { resource, actions } of grants) {
    if (resource.db !== db.databaseName || !Object.hasOwn(expected, resource.collection) ||
        actions.some((action) => !expected[resource.collection].includes(action))) {
      return 'excess';
    }

    allowed.set(resource.collection, new Set([...(allowed.get(resource.collection) || []), ...actions]));
  }

  const complete = Object.entries(expected).every(([name, actions]) =>
    actions.every((action) => allowed.get(name)?.has(action)));
  return complete ? 'ok' : 'missing';
}

export function credentialReview(previous, uri, secret, now) {
  const url = new URL(uri);

  if (!url.username || !url.password || !secret) {
    throw new Error('Database identity missing');
  }

  const credential = createHmac('sha256', secret)
    .update(JSON.stringify(['database-review', url.username, url.password])).digest('hex');
  const since = previous?.credential === credential ? previous.since : now;
  return { credential, since, review: since + 90 * 86400000 };
}

export async function checkBookingAccess(db, now = Date.now()) {
  if (db.databaseName !== 'wp_booking_production') {
    return;
  }

  const locks = db.collection('discovery_locks');
  const id = 'access-check';

  try {
    const previous = await locks.findOne({ _id: id });

    if (previous?.at > now - 3600000) {
      return;
    }

    const status = await checkAccess(db, 'booking');
    const history = credentialReview(previous, process.env.MONGODB_URI, process.env.BOOKING_SECRET, now);
    await locks.updateOne({ _id: id }, { $set: { ...history, at: now, status } }, { upsert: true });

    if (history.review <= now + 7 * 86400000) {
      console.warn('Booking database credential rotation due');
    }

    if (status !== 'ok') {
      console.warn('Booking database access needs review', status);
    }
  } catch {
    console.error('Booking database permission check unavailable');
  }
}
