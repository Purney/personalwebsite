import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { databaseFor } from '../packages/crm/server/setup.js';
import { calls } from '../apps/crm/preview/meetings.js';
import { classifyMeeting, excerptKey } from '../packages/crm/server/meeting-review.js';

if (process.argv.length !== 3 || process.argv[2] !== '--fictional') {
  throw new Error('Pass --fictional to check only the two built-in discovery calls.');
}

const folder = new URL('../.crm-rehearsal/', import.meta.url);
const env = parseEnv(await readFile(new URL('../apps/crm/.env.local', import.meta.url), 'utf8'));
const { CRM_OPENAI_API_KEY: apiKey } = parseEnv(await readFile(new URL('../apps/crm/.env.research.local', import.meta.url), 'utf8'));

if (!apiKey || env.CRM_RECORDS_DB !== 'crm_records_production') {
  throw new Error('Shared budget or provider unavailable.');
}

const { client, db } = databaseFor('records', env);
const options = { apiKey, budget: db.collection('preferences') };

try {
  await mkdir(folder, { recursive: true });
  await client.connect();

  for (const call of calls.slice(0, 2)) {
    const key = excerptKey(call);
    const path = new URL(key + '.json', folder);

    try {
      await writeFile(path, 'null', { flag: 'wx' });
    } catch (error) {
      if (error.code !== 'EEXIST') {
        throw error;
      }

      console.log(call.id, 'already attempted. Skipping.');
      continue;
    }

    const review = await classifyMeeting(call, options);

    if (!review) {
      console.log(call.id, 'no verified result. Check usage before retrying.');
      process.exitCode = 1;
      break;
    }

    await writeFile(path, JSON.stringify(review));
    console.log(call.id, key, JSON.stringify(review.facts));
  }
} catch (error) {
  const category = ['MongoServerSelectionError', 'MongoServerError', 'MongoNetworkError'].includes(error.name)
    ? error.name : ['ECONNREFUSED', 'ETIMEOUT', 'ENOTFOUND', 'EACCES'].includes(error.code) ? error.code : 'Unknown';
  console.error('Provider check unavailable.', category, 'No automatic retries.');
  process.exitCode = 1;
} finally {
  await client.close();
}
