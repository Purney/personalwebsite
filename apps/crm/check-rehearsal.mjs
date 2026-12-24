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

if (process.env.VERCEL_ENV === 'production' && process.env.CRM_WORKSPACE_ENABLED === 'true') {
  const keys = [process.env.CRM_PRIVATE_FIELDS_KEY, process.env.CRM_BACS_KEY].map((key) => key?.trim());

  if (!keys.every((key) => /^[a-f0-9]{64}$/.test(key)) || new Set(keys).size !== keys.length) {
    throw new Error('Two distinct CRM encryption keys are required');
  }

  if (process.env.CRM_RECORDS_MIGRATION_URI || process.env.CRM_AUTH_MIGRATION_URI ||
      process.env.PORTAL_AUTH_MIGRATION_URI || process.env.CRM_RECEIVER_TEST_SECRET) {
    throw new Error('Remove temporary access before deploying the live CRM');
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

    await table.updateOne(filter, { $setOnInsert: { expires: Date.now() + 86400000 } }, { upsert: true });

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
