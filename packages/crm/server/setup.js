import { requireSecureTransport } from '../../../lib/database-security.js';
import { randomBytes } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { createAuthIndexes } from './auth.js';
import { deploymentAuth } from './deployment.js';
import { createRecordIndexes } from './records.js';

export function databaseFor(app, env, migration = false) {
  if (!['crm', 'portal', 'records'].includes(app)) {
    throw new Error('Unknown application');
  }

  const prefix = app === 'records' ? 'CRM_RECORDS_' : app.toUpperCase() + '_AUTH_';
  const name = env[prefix + 'DB'];
  const uri = env[prefix + (migration ? 'MIGRATION_URI' : 'URI')];

  const database = app === 'records' ? 'crm_records' : app + '_auth';

  if (!new RegExp('^' + database + '_(local|preview|production)$').test(name)) {
    throw new Error('Invalid auth database');
  }

  if (env.VERCEL_ENV && !name.endsWith('_' + env.VERCEL_ENV)) {
    throw new Error('Unexpected deployment environment');
  }

  if (!uri || !uri.startsWith('mongodb+srv://') || uri === env.MONGODB_URI ||
      (migration && uri === env[prefix + 'URI'])) {
    throw new Error('Dedicated Atlas credentials required');
  }

  const client = new MongoClient(uri, {
    appName: 'wp-' + app,
    tls: true,
    waitQueueTimeoutMS: 5000,
    connectTimeoutMS: 5000,
    serverSelectionTimeoutMS: 5000,
    maxPoolSize: 5,
  });

  requireSecureTransport(client, env.VERCEL_ENV === 'production');

  return { client, db: client.db(name) };
}

export async function initialiseAuth(app, db, env) {
  if (app === 'records') {
    await createRecordIndexes(db);
    return;
  }

  deploymentAuth(app, db, env);
  await createAuthIndexes(db);

  if (app === 'crm') {
    const issuer = env.CRM_OIDC_ISSUER;
    const subject = env.CRM_OIDC_OWNER_SUBJECT;

    if (issuer === 'https://accounts.google.com' && !/^[a-f0-9]{64}$/.test(subject)) {
      throw new Error('A confirmed Google owner fingerprint is required');
    }

    await db.collection('identities').updateOne(
      { issuer, subject },
      { $setOnInsert: { _id: randomBytes(16).toString('hex'), active: true, version: 1 } },
      { upsert: true }
    );
  }
}
