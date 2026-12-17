import { MongoClient } from 'mongodb';
import { seedPilot, verifyPilot } from './preview/portal-pilot.mjs';
import { createAuthIndexes } from '../../packages/crm/server/auth.js';
import { createPortalIndexes } from '../../packages/crm/server/portal-indexes.js';
import { deploymentAuth } from '../../packages/crm/server/deployment.js';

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
    const { authInfo } = await client.db(databases[0]).command({ connectionStatus: 1 });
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
  if (env.VERCEL_ENV !== 'production' || env.PORTAL_PILOT_ENABLED !== 'false' ||
      env.PORTAL_AUTH_DB !== auth || env.PORTAL_READ_DB !== published ||
      env.PORTAL_OIDC_ISSUER !== 'https://dev-vuyze785gwn4gtrj.eu.auth0.com/' ||
      env.PORTAL_OIDC_PASSKEY_ACR !== 'auth0-passkey-v1') {
    throw new Error('Unexpected pilot configuration');
  }

  await verifiedClient(env.PORTAL_AUTH_URI, 'portal_auth_runtime', 'readWrite', [auth], async (client) => {
    deploymentAuth('portal', client.db(auth), env);
  });
  await verifiedClient(env.PORTAL_READ_URI, 'portal_published_reader', 'read', [published], async (client) => {
    await client.db(published).collection('portal_memberships').findOne({ _id: 'permission-check' });
  });
  console.log('Portal runtime roles verified.');

  if (env.PORTAL_INDEX_URI) {
    await verifiedClient(env.PORTAL_INDEX_URI, 'portal_index_setup', 'readWrite', [auth, published], async (client) => {
      await createAuthIndexes(client.db(auth));
      await createPortalIndexes(client.db(published));
    });
    console.log('Portal indexes ready.');
  }

  if (env.PORTAL_FIXTURE_URI) {
    await verifiedClient(env.PORTAL_FIXTURE_URI, 'portal_fixture_setup', 'readWrite', [published], async (client) => {
      await seedPilot(client.db(published), env.PORTAL_TEST_PIN);
    });
    await verifiedClient(env.PORTAL_READ_URI, 'portal_published_reader', 'read', [published], async (client) => {
      await verifyPilot(client.db(published), env.PORTAL_TEST_PIN);
    });
    console.log('Portal fictional workspace isolation verified.');
  }
}
