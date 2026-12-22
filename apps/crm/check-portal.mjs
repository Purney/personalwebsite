import { MongoClient } from 'mongodb';
import { createAuthIndexes } from '../../packages/crm/server/auth.js';
import { createPortalIndexes } from '../../packages/crm/server/portal-indexes.js';
const auth = 'portal_auth_production';
const published = 'portal_published_production';

async function verifiedClient(uri, user, role, databases, action) {
  const client = new MongoClient(uri, { tls: true, serverSelectionTimeoutMS: 10000, maxPoolSize: 2 });
  const options = client.options;

  if (options.srvHost !== 'bookings.ndxbjqn.mongodb.net' || options.tls !== true ||
      options.tlsInsecure || options.tlsAllowInvalidCertificates || options.tlsAllowInvalidHostnames) {
    throw new Error('Unexpected Atlas connection');
  }

  try {
    const { authInfo } = await client.db(auth).command({ connectionStatus: 1 });
    const users = authInfo.authenticatedUsers;
    const roles = authInfo.authenticatedUserRoles;

    if (users.length !== 1 || users[0].user !== user || users[0].db !== 'admin' ||
        roles.length !== databases.length ||
        !databases.every((db) => roles.some((entry) => entry.db === db && entry.role === role))) {
      throw new Error('Unexpected portal permissions');
    }

    await action(client);
  } finally {
    await client.close();
  }
}

// This one-off credential expires in Atlas. Never run migrations on portal requests.
export async function provisionPortal(env) {
  if (env.VERCEL_ENV !== 'production' || env.PORTAL_AUTH_DB !== auth ||
      env.PORTAL_READ_DB !== published || !env.PORTAL_NATIVE_KEY) {
    throw new Error('Unexpected pilot configuration');
  }

  await verifiedClient(env.PORTAL_AUTH_URI, 'portal_auth_runtime', 'readWrite', [auth], async (client) => {
    await client.db(auth).collection('device_live').findOne({ _id: 'permission-check' });
  });
  await verifiedClient(env.PORTAL_READ_URI, 'portal_published_reader', 'read', [published], async (client) => {
    await client.db(published).collection('portal_memberships').findOne({ _id: 'permission-check' });
  });
  console.log('Portal runtime roles verified.');

  await verifiedClient(env.PORTAL_INDEX_URI, 'portal_index_setup', 'readWrite', [auth, published], async (client) => {
    await createAuthIndexes(client.db(auth));
    await createPortalIndexes(client.db(published));
  });
  console.log('Portal indexes ready.');
}
