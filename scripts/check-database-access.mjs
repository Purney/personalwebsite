import { MongoClient } from 'mongodb';
import { checkAccess, permissions, requireSecureTransport } from '../lib/database-security.js';

const targets = {
  booking: ['wp_booking_production', 'MONGODB_URI'],
  crm: ['crm_auth_production', 'CRM_AUTH_URI'],
  records: ['crm_records_production', 'CRM_RECORDS_URI'],
  portal: ['portal_auth_production', 'PORTAL_AUTH_URI'],
};
const [service, mode] = process.argv.slice(2);

if (!Object.hasOwn(targets, service) || !['role', 'current', 'candidate'].includes(mode)) {
  throw new Error('Choose booking, crm, records or portal followed by role, current or candidate');
}

const [database, variable] = targets[service];

if (mode === 'role') {
  const actions = new Map();

  for (const [collection, grants] of Object.entries(permissions[service])) {
    for (const grant of grants) {
      const action = grant.replace(/[A-Z]/g, (letter) => '_' + letter).toUpperCase();
      const resources = actions.get(action) || [];
      resources.push({ db: database, collection });
      actions.set(action, resources);
    }
  }

  console.log(JSON.stringify({
    roleName: 'wp_' + service + '_runtime',
    actions: Array.from(actions, ([action, resources]) => ({ action, resources })),
    inheritedRoles: [],
  }, null, 2));
} else {
  const candidate = mode === 'candidate';
  const uri = process.env[candidate ? 'ATLAS_CANDIDATE_URI' : variable];
  let client;

  try {
    if (!uri?.startsWith('mongodb+srv://') || (candidate && uri === process.env[variable])) {
      throw new Error();
    }

    client = new MongoClient(uri, { tls: true, maxPoolSize: 1, serverSelectionTimeoutMS: 8000 });
    requireSecureTransport(client, true);
    const result = await checkAccess(client.db(database), service);
    console.log(service, result);
    process.exitCode = result === 'ok' ? 0 : 1;
  } catch {
    console.error('Access check failed. Verify the protected environment and Atlas connection.');
    process.exitCode = 1;
  } finally {
    await client?.close();
  }
}
