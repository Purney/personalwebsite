import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { BSON } from 'mongodb';
import { createRecordIndexes } from './records.js';

const collections = [
  'companies', 'contacts', 'match_locks', 'opportunities', 'activities', 'inbox', 'preferences', 'audit',
];
const header = Buffer.from('wp-crm-records-v1');
const maxBytes = 16 * 1024 * 1024;

// Small pilot databases only. Keep this code and key outside the web deployment.
export async function encryptedSnapshot(db, key) {
  const snapshot = await db.client.withSession((session) => session.withTransaction(async () => {
    const rows = {};
    let bytes = 0;

    for (const name of collections) {
      rows[name] = [];

      for await (const item of db.collection(name).find({}, { session })) {
        bytes += BSON.calculateObjectSize(item) + 16;

        if (bytes > maxBytes) {
          throw new Error('Snapshot exceeds pilot size limit');
        }

        rows[name].push(item);
      }
    }

    return BSON.serialize({ capturedAt: new Date(), rows });
  }, { readConcern: { level: 'snapshot' } }));

  if (snapshot.length > maxBytes) {
    throw new Error('Snapshot exceeds pilot size limit');
  }

  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(header);
  const encrypted = Buffer.concat([cipher.update(snapshot), cipher.final()]);

  return Buffer.concat([header, nonce, cipher.getAuthTag(), encrypted]);
}

// Rehearsal only. Never import into an existing database or enable outbound messages.
export async function restoreRehearsal(db, key, archive) {
  if (!/^crm_restore_[a-z0-9]+$/.test(db.databaseName) ||
      !db.client.options.hosts.every(({ host }) => ['localhost', '127.0.0.1', '::1'].includes(host)) ||
      !db.client.options.hosts.length || db.client.options.srvHost ||
      !archive.subarray(0, header.length).equals(header) || archive.length > maxBytes + header.length + 28) {
    throw new Error('Invalid archive or restore target');
  }

  const payload = archive.subarray(header.length);
  const cipher = createDecipheriv('aes-256-gcm', key, payload.subarray(0, 12));
  cipher.setAAD(header);
  cipher.setAuthTag(payload.subarray(12, 28));
  const { rows, capturedAt } = BSON.deserialize(Buffer.concat([cipher.update(payload.subarray(28)), cipher.final()]));

  if (!(capturedAt instanceof Date) || !collections.every((name) => Array.isArray(rows[name])) ||
      await db.listCollections().hasNext()) {
    throw new Error('Expected complete archive and empty restore database');
  }

  for (const name of collections) {
    await db.createCollection(name);
  }

  await db.client.withSession((session) => session.withTransaction(async () => {
    for (const name of collections) {
      if (rows[name].length) {
        await db.collection(name).insertMany(rows[name], { session });
      }
    }

    await db.collection('preferences').updateOne({ _id: 'owner' }, { $set: { email: false } }, { session });
    await db.collection('inbox').updateMany({ mail: 'pending' }, { $set: { mail: 'review' } }, { session });
  }));

  await createRecordIndexes(db);

  return capturedAt;
}
