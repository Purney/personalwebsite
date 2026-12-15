import { randomBytes } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { createAuthIndexes } from './auth.js';
import { deploymentAuth } from './deployment.js';

export function databaseFor(app, env, migration = false) {
  if (app !== 'crm' && app !== 'portal') {
    throw new Error('Unknown application');
  }

  const prefix = app.toUpperCase() + '_AUTH_';
  const name = env[prefix + 'DB'];
  const uri = env[prefix + (migration ? 'MIGRATION_URI' : 'URI')];

  if (!new RegExp('^' + app + '_auth_(local|preview|production)$').test(name)) {
    throw new Error('Invalid auth database');
  }

  if (env.VERCEL_ENV && !name.endsWith('_' + env.VERCEL_ENV)) {
    throw new Error('Unexpected deployment environment');
  }

  if (!uri || !uri.startsWith('mongodb+srv://') || (migration && uri === env[prefix + 'URI'])) {
    throw new Error('Dedicated Atlas credentials required');
  }

  const client = new MongoClient(uri, {
    tls: true,
    serverSelectionTimeoutMS: 5000,
    maxPoolSize: 5,
  });

  if (client.options.tlsInsecure || client.options.tlsAllowInvalidCertificates ||
      client.options.tlsAllowInvalidHostnames || client.options.tls !== true) {
    throw new Error('Strict TLS required');
  }

  return { client, db: client.db(name) };
}

export async function initialiseAuth(app, db, env) {
  deploymentAuth(app, db, env);
  await createAuthIndexes(db);

  if (app === 'crm') {
    const issuer = env.CRM_OIDC_ISSUER;
    const subject = env.CRM_OIDC_OWNER_SUBJECT;

    await db.collection('identities').updateOne(
      { issuer, subject },
      { $setOnInsert: { _id: randomBytes(16).toString('hex'), active: true, version: 1 } },
      { upsert: true }
    );
  }
}
