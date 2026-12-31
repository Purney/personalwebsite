import { createHash, randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { databaseFor } from '../packages/crm/server/setup.js';

// Local operator only. No HTTP route can promote a staged registration.
export async function approveFirstOwner(db, context, subject, reference) {
  if (!/^[a-f0-9]{32}$/.test(reference) || !/^[a-f0-9]{64}$/.test(subject)) {
    throw new Error('Invalid pairing reference');
  }

  const credentials = db.collection('login_limits');
  const attempts = db.collection('login_attempts');
  const candidate = 'candidate:' + createHash('sha256').update(reference).digest('hex');

  await db.client.withSession((session) => session.withTransaction(async () => {
    const owner = await db.collection('identities').findOne({
      issuer: context.issuer, subject, active: true,
    }, { session });

    if (!owner || !Number.isSafeInteger(owner.version) || owner.version < 1 ||
        await credentials.findOne({ app: 'crm', identityId: owner._id, publicKey: { $exists: true } }, { session })) {
      throw new Error('Initial setup unavailable');
    }

    const binding = { ...context, subject, identityId: owner._id, version: owner.version };
    const staged = await attempts.findOneAndDelete({
      ...binding, _id: candidate, expiresAt: { $gt: new Date() },
    }, { session });

    if (!staged?.id || !staged.publicKey || !Number.isSafeInteger(staged.counter)) {
      throw new Error('Pending registration unavailable');
    }

    const created = Date.now();
    await credentials.insertOne({ _id: 'owner-initial:' + subject, at: new Date(created) }, { session });
    await credentials.insertOne({
      ...binding, _id: 'owner-key:' + subject + ':' + owner.version, key: randomBytes(32).toString('hex'),
      id: staged.id, publicKey: staged.publicKey, counter: staged.counter, created, label: 'First owner passkey',
    }, { session });
    await attempts.deleteMany({ ...binding, _id: /^candidate:/ }, { session });
  }, { timeoutMS: 10000 }));
}

async function run() {
  const origin = 'https://www.william-purnell.com';
  const issuer = 'https://accounts.google.com';
  const audience = process.env.CRM_OIDC_CLIENT_ID;
  const subject = process.env.CRM_OIDC_OWNER_SUBJECT;

  if (!process.stdin.isTTY || !process.stdout.isTTY || process.env.VERCEL ||
      process.env.CRM_AUTH_DB !== 'crm_auth_production' || process.env.CRM_OIDC_ORIGIN !== origin ||
      !audience?.endsWith('.apps.googleusercontent.com')) {
    throw new Error('Use the trusted desktop');
  }

  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  let client;

  try {
    console.log('William Purnell CRM | First owner passkey');
    console.log('Only approve a key you just created yourself at ' + origin + '/crm.');
    console.log('Never use a reference sent by another person. Close this window to cancel.');
    const reference = (await terminal.question('Paste the pairing reference from your own CRM page and press Enter: ')).trim();

    if (!/^[a-f0-9]{32}$/.test(reference)) {
      throw new Error('Invalid pairing reference');
    }

    const connection = databaseFor('crm', { ...process.env, VERCEL_ENV: 'production' });
    client = connection.client;
    await approveFirstOwner(connection.db, { app: 'crm', issuer, audience, origin }, subject, reference);
    console.log('Passkey approved. Return to the CRM and sign in with your new passkey.');
  } finally {
    terminal.close();
    await client?.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch(() => {
    console.error('Approval could not be confirmed. Check the reference, expiry and existing owner keys. No login was granted by this tool.');
    process.exitCode = 1;
  });
}
