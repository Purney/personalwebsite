import assert from 'node:assert/strict';
import { calls, calendar } from '../apps/crm/preview/meetings.js';
import { dryRun, importBatch, reverseBatch } from '../packages/crm/server/fathom.js';

const args = process.argv.slice(2);

if (args.length > 1 || (args.length && !['--dry-run', '--rehearse'].includes(args[0]))) {
  throw new Error('Use --dry-run or --rehearse with built-in fictional data only');
}

const records = [];
console.table(dryRun(records, calls, calendar));

if (args[0] === '--rehearse') {
  importBatch(records, calls, calendar, 'pilot-1');
  const repeat = importBatch(records, calls, calendar, 'pilot-2');
  assert.equal(records.length, calls.length);
  assert.ok(repeat.every((entry) => entry.status === 'Duplicate'));

  records[0].reviewed = true;
  const retained = reverseBatch(records, 'pilot-1');
  assert.deepEqual(retained, [records[0]]);
  console.log('Rehearsal passed. All repeats skipped. Rollback preserved the reviewed record.');
}
