import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { researchModel } from '../packages/crm/server/research-ai.js';

const path = new URL('../apps/crm/.env.research.local', import.meta.url);
const config = existsSync(path) ? parseEnv(readFileSync(path, 'utf8')) : {};
const flags = new Set(process.argv.slice(2));
const verify = flags.has('--verify');

if ([...flags].some((flag) => !['--verify', '--registry'].includes(flag))) {
  throw new Error('Usage: npm run research:check -- [--verify] [--registry]');
}

async function check(name, url, auth) {
  const value = config[name]?.trim();

  if (!value) {
    console.log(name, 'missing');
    process.exitCode = 1;
    return;
  }

  if (!verify) {
    console.log(name, 'present, unverified');
    return;
  }

  try {
    const response = await fetch(url, {
      headers: { Authorization: auth(value), Accept: 'application/json' },
      redirect: 'error', signal: AbortSignal.timeout(8000),
    });
    const result = await response.json().catch(() => null);
    const reason = result?.error?.code === 'invalid_api_key' ? 'invalid_api_key' : '';
    console.log(name, 'access check HTTP', response.status, reason);

    if (response.status !== 200) {
      process.exitCode = 1;
    }
  } catch {
    console.error(name, 'could not verify access');
    process.exitCode = 1;
  }
}

if (flags.has('--registry')) {
  await check('CRM_COMPANIES_HOUSE_API_KEY',
    'https://api.company-information.service.gov.uk/search/companies?q=WPResearchFixture0000&items_per_page=1',
    (value) => 'Basic ' + Buffer.from(value + ':').toString('base64'));
}

await check('CRM_OPENAI_API_KEY',
  'https://api.openai.com/v1/models/' + researchModel,
  (value) => 'Bearer ' + value);
