import { loadEnvFile } from 'node:process';
import { databaseFor, initialiseAuth } from '../packages/crm/server/setup.js';
import { deploymentAuth } from '../packages/crm/server/deployment.js';

const [, , app, mode] = process.argv;

if (!['crm', 'portal'].includes(app) || !['--check', '--apply'].includes(mode)) {
  console.error('Usage: npm run auth:setup -- <crm|portal> <--check|--apply>');
  process.exitCode = 1;
} else {
  let runtime;
  let migration;

  try {
    loadEnvFile('apps/' + app + '/.env.local');
    runtime = databaseFor(app, process.env);
    deploymentAuth(app, runtime.db, process.env);

    if (mode === '--apply') {
      loadEnvFile('.env.' + app + '-migration.local');
      migration = databaseFor(app, process.env, true);
      await initialiseAuth(app, migration.db, process.env);
      console.log('Auth indexes and initial access provisioned.');
    } else {
      console.log('Local configuration validated. No connection attempted.');
    }
  } catch (error) {
    const missing = /^Missing (CRM|PORTAL)_OIDC_[A-Z_]+$/.test(error.message);

    console.error(missing ? error.message : 'Setup failed. Check private environment files, database settings and permissions.');
    process.exitCode = 1;
  } finally {
    await runtime?.client.close();
    await migration?.client.close();
  }
}
