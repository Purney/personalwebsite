import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { verifyRehearsalAccess } from './preview/rehearsal-access.mjs';

async function check() {
  const uri = process.env.CRM_REHEARSAL_URI;

  if (process.env.CRM_RESEARCH_DEMO !== 'true' || !uri?.startsWith('mongodb+srv://') ||
      process.env.CRM_SYNC_ENABLED === 'true' || process.env.CRM_MAILGUN_KEY) {
    throw new Error();
  }

  const client = new MongoClient(uri, { tls: true, serverSelectionTimeoutMS: 10000, maxPoolSize: 2 });

  try {
    const db = client.db('crm_rehearsal');
    await verifyRehearsalAccess(db);

    const boards = db.collection('pipeline_rehearsal');
    const probe = { _id: 'check-' + randomUUID(), synthetic: true };
    await boards.insertOne(probe);

    try {
      if (!await boards.findOne(probe)) {
        throw new Error();
      }
    } finally {
      const result = await boards.deleteOne(probe);

      if (result.deletedCount !== 1) {
        throw new Error();
      }
    }
  } finally {
    await client.close();
  }
}

if (process.env.VERCEL_ENV === 'production' && process.env.PORTAL_PREVIEW) {
  const { previewConfig } = await import('./app/portal/device/preview.js');
  const { databaseFor } = await import('../../packages/crm/server/setup.js');
  const config = previewConfig(process.env);

  if (!config) {
    throw new Error('Invalid preview invitation configuration');
  }

  const { db, client } = databaseFor('portal', process.env);
  try {
    const table = db.collection('welcome_preview');
    const filter = { _id: config.grant };

    if (!await table.findOne(filter)) {
      // Only the retired, isolated two-user pilot. Never touch device_live or owner sessions.
      await db.collection('device_pilot').deleteMany({});
      await db.collection('sessions').deleteMany({ app: 'portal-pilot' });
      await db.collection('login_attempts').deleteMany({ app: 'portal-pilot' });
      await table.updateOne(filter, { $setOnInsert: { expires: Date.now() + 86400000 } }, { upsert: true });
    }

    console.log('Private invitation ready. Legacy pilot disabled.');
  } finally {
    await client.close();
  }
}

if (process.env.PORTAL_INDEX_URI) {
  try {
    const { provisionPortal } = await import('./check-portal.mjs');
    await provisionPortal(process.env);
  } catch {
    console.error('Portal provisioning failed. Check pilot settings and dedicated Atlas roles.');
    process.exitCode = 1;
  }
}

if (process.env.CRM_REHEARSAL_EDIT === 'true') {
  try {
    await check();
    console.log('Rehearsal database permissions and temporary record check passed.');
  } catch {
    console.error('Rehearsal database verification failed. Check isolation and availability.');
    process.exitCode = 1;
  }
}
