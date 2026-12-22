import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { MongoClient } from 'mongodb';
import { MongoMemoryReplSet, MongoMemoryServer } from 'mongodb-memory-server-core';
import { briefStore } from '../packages/crm/server/research-briefs.js';
import { offers } from '../packages/crm/server/research.js';
import { examples } from '../apps/crm/preview/examples.js';
import { syntheticWorkflow } from '../apps/crm/preview/providers.js';
import { page } from '../apps/crm/preview/page.js';
import { sampleContext } from '../apps/crm/preview/questionnaires.js';
import { ownerInput } from '../packages/crm/server/research-context.js';
import { pipelineStore } from '../apps/crm/preview/pipeline-store.js';
import { pipelineStyles, pipelineView } from '../apps/crm/app/pipeline/view.js';
import { calls, meetingInbox } from '../apps/crm/preview/meetings.js';
import { meetingView } from '../apps/crm/app/pipeline/meetings.js';

const now = Date.parse('2026-12-15T10:00:00Z');
const host = '127.0.0.1';
const persistent = process.argv.includes('--persistent');
const port = persistent ? 4318 : 4317;
const origin = 'http://' + host + ':' + port;
const css = await readFile(new URL('../apps/crm/preview/style.css', import.meta.url));
const inter = await readFile(new URL('../public/fonts/inter-latin.woff2', import.meta.url));
async function localCluster() {
  if (!persistent) {
    return MongoMemoryReplSet.create({ replSet: { count: 1, ip: host } });
  }

  const dbPath = fileURLToPath(new URL('../.crm-rehearsal/mongo/', import.meta.url));
  await mkdir(dbPath, { recursive: true });
  return MongoMemoryServer.create({ instance: { ip: host, dbPath, storageEngine: 'wiredTiger' } });
}

const cluster = await localCluster();
const client = await MongoClient.connect(cluster.getUri());
const db = client.db('crm_research_synthetic');
const store = briefStore(db, syntheticWorkflow(now));
const pipeline = await pipelineStore(db);

async function refresh(example, row, action, changes) {
  const reset = action === 'reset';
  const start = reset ? now + example.hours * 3600000 : row.start;
  const { answers, context } = sampleContext(example, row?.context, action, changes);

  await store.refresh({
    ...example, answers, context, cancelled: action === 'cancel',
    start: action === 'move' ? start + 86400000 : start,
    revision: (row?.revision ?? 0) + 1,
  }, now);

  await store.draftDue(now);
}

for (const example of examples) {
  await refresh(example, null, 'reset');
}

async function handle(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');

  if (req.headers.host !== host + ':' + port || !['GET', 'POST'].includes(req.method)) {
    return res.writeHead(403).end();
  }

  if (req.url === '/fonts/inter-latin.woff2' && req.method === 'GET') {
    return res.writeHead(200, { 'Content-Type': 'font/woff2' }).end(inter);
  }

  if (req.url === '/style.css' && req.method === 'GET') {
    return res.writeHead(200, { 'Content-Type': 'text/css' }).end(css + pipelineStyles);
  }

  const meeting = calls.find((entry) => req.url === '/pipeline/' + entry.id);
  const selected = meeting || examples.find((entry) => req.url === '/pipeline/' + entry.id);
  const html = { 'Content-Type': 'text/html; charset=utf-8' };

  if (selected && req.method === 'GET') {
    const board = await pipeline.read();
    const content = meeting ? meetingView(board, selected.id, true) : pipelineView(board, selected.id, true, meetingInbox(board));

    return res.writeHead(200, html).end(`<!doctype html><html lang="en-GB"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>${meeting ? 'Meeting review' : 'Sales pipeline'} · Synthetic CRM</title><link rel="stylesheet" href="/style.css"></head>
      <body><main>${content}</main></body></html>`);
  }

  const item = req.url === '/' ? examples[0] : examples.find((entry) => req.url === '/' + entry.id);

  if (!item && !selected) {
    return res.writeHead(404).end();
  }

  const row = selected ? null : await store.read(item.id);

  if (req.method === 'GET') {
    return res.writeHead(200, html).end(page(row));
  }

  if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/x-www-form-urlencoded' ||
      !/^\d{1,5}$/.test(req.headers['content-length'] || '') || Number(req.headers['content-length']) > 32000) {
    return res.writeHead(403).end();
  }

  let body = '';

  for await (const part of req) {
    body += part;
  }

  const fields = new URLSearchParams(body);
  const action = fields.get('action');

  if (new Set(fields.keys()).size !== fields.size) {
    return res.writeHead(400).end();
  }

  if (selected) {
    const status = await pipeline.change(selected.id, fields);

    if (status !== 303) {
      return res.writeHead(status).end('The action is unavailable. Reload the pipeline to see the latest version.');
    }

    return res.writeHead(303, { Location: '/pipeline/' + selected.id }).end();
  }

  if (fields.get('revision') !== String(row.revision) || (row.cancelled && action !== 'reset')) {
    return res.writeHead(409, html).end(page(row, 'The call has changed. Review the latest version.'));
  }

  if (action === 'review') {
    const changes = ownerInput(fields);

    if (!changes) {
      return res.writeHead(400, html).end(page(row, 'Check your selections and use up to 500 characters per field.'));
    }

    await refresh(item, row, action, changes);
  } else if (action === 'override') {
    const reason = fields.get('reason');
    const offer = fields.get('offer');

    if (!reason?.trim() || reason.length > 240 || !Object.hasOwn(offers, offer)) {
      return res.writeHead(400, html).end(page(row, 'Choose a service and add a short reason for the change.'));
    }

    await store.override(item.id, row.revision, offer, reason, now);
  } else if (action === 'reminder' && row.reminder?.state === 'pending') {
    await store.prepareReminder(item.id, row.revision, row.reminder.due);
  } else if (['reset', 'move', 'update', 'cancel'].includes(action)) {
    await refresh(item, row, action);
  } else {
    return res.writeHead(400).end();
  }

  return res.writeHead(303, { Location: '/' + item.id }).end();
}

const server = createServer((req, res) => {
  handle(req, res).catch(() => res.writeHead(500).end('Preview unavailable'));
});

async function stop() {
  server.close();
  await client.close();
  await cluster.stop(persistent ? { doCleanup: false } : undefined);
}

server.on('error', async () => {
  console.error('Unable to start the local preview. Check port ' + port + '.');
  await stop();
  process.exitCode = 1;
});
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
server.listen(port, host, () => console.log('Synthetic call briefs at ' + origin));
