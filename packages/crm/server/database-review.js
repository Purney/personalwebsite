import { checkAccess, credentialReview } from '../../../lib/database-security.js';
import { databaseFor } from './setup.js';

const day = 86400000;
const hour = day / 24;
const id = 'security:database-review';
const services = { records: 'CRM records', crm: 'Owner login', portal: 'Portal login' };
const prefixes = { records: 'CRM_RECORDS', crm: 'CRM_AUTH', portal: 'PORTAL_AUTH' };

export async function reviewDatabases(db, now = Date.now(), env = process.env, connect = databaseFor) {
  const store = db.collection('preferences');
  const previous = await store.findOne({ _id: id });

  if (previous?.checked > now - hour) {
    return;
  }

  const result = { checked: now };

  for (const service of Object.keys(services)) {
    let connection;

    try {
      const uri = env[prefixes[service] + '_URI'];
      const history = credentialReview(previous?.[service], uri, env.CRM_PRIVATE_FIELDS_KEY, now);

      if (service !== 'records') {
        connection = connect(service, env);
      }

      const status = await checkAccess(connection?.db || db, service);
      result[service] = { ...history, status };
    } catch {
      result[service] = { ...previous?.[service], status: 'unavailable' };
    } finally {
      await connection?.client.close();
    }
  }

  await store.updateOne({ _id: id }, { $set: result }, { upsert: true });
}

export async function databaseWarnings(db, now = Date.now()) {
  const state = await db.collection('preferences').findOne({ _id: id });

  if (!state || state.checked < now - 2 * hour) {
    return ['Database checks are overdue. Review the CRM notification schedule.'];
  }

  const warnings = [];

  for (const [service, label] of Object.entries(services)) {
    const item = state[service];

    if (item?.status === 'excess') {
      warnings.push(label + ' has broader database permissions than required. Review the Atlas role.');
    } else if (item?.status !== 'ok') {
      warnings.push(label + ' database access could not be verified. Check Atlas and the production connection.');
    }

    if (item?.review <= now + 7 * day) {
      warnings.push(label + ' credential rotation due by ' + new Date(item.review).toISOString().slice(0, 10) + '.');
    }
  }

  return warnings;
}
