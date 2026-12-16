import { randomBytes } from 'node:crypto';
import { readFile, writeFile, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import { MongoClient } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { encryptedSnapshot, restoreRehearsal } from '../packages/crm/server/recovery.js';

// Separate backup runner. Never load the web application's environment.
const mode = process.argv[2];
const rehearsal = mode === '--self-test';
const key = rehearsal ? randomBytes(32) : Buffer.from(process.env.CRM_BACKUP_KEY ?? '', 'base64');

async function checkCopy(archive) {
  const cluster = await MongoMemoryReplSet.create({ replSet: { count: 1, ip: '127.0.0.1' } });
  const client = new MongoClient(cluster.getUri());

  try {
    if (rehearsal) {
      const db = client.db('crm_records_local');
      await db.collection('contacts').insertOne({ _id: 'fictional' });
      archive = await encryptedSnapshot(db, key);
    }

    const target = client.db('crm_restore_' + randomBytes(8).toString('hex'));
    const capturedAt = await restoreRehearsal(target, key, archive);

    if (rehearsal && !await target.collection('contacts').findOne({ _id: 'fictional' })) {
      throw new Error();
    }

    console.log('Isolated CRM restore passed. Snapshot UTC', capturedAt.toISOString());
  } finally {
    await client.close();
    await cluster.stop();
  }
}

async function backup(folder) {
  const uri = process.env.CRM_BACKUP_READ_URI;

  if (!uri?.startsWith('mongodb+srv://') || !isAbsolute(folder)) {
    throw new Error();
  }

  const destination = await realpath(folder);
  const path = relative(await realpath(new URL('../', import.meta.url)), destination);

  if (!isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep)) {
    throw new Error();
  }

  const client = new MongoClient(uri, { tls: true, tlsAllowInvalidCertificates: false, tlsAllowInvalidHostnames: false });

  try {
    const archive = await encryptedSnapshot(client.db('crm_records_production'), key);
    const name = 'crm-records-' + Date.now() + '.enc';
    await writeFile(join(destination, name), archive, { flag: 'wx', mode: 0o600 });
    console.log('Encrypted records snapshot created', name);
  } finally {
    await client.close();
  }
}

try {
  if (key.length !== 32) {
    throw new Error();
  }

  if (rehearsal) {
    await checkCopy();
  } else if (mode === '--snapshot') {
    await backup(process.argv[3]);
  } else if (mode === '--verify') {
    await checkCopy(await readFile(process.argv[3]));
  } else {
    throw new Error();
  }
} catch {
  console.error('CRM backup check failed. Check mode, credentials, key, access and destination.');
  process.exitCode = 1;
}
