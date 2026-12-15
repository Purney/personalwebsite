import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { MongoClient } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { briefStore } from '../packages/crm/server/research-briefs.js';
import { offers } from '../packages/crm/server/research.js';
import { examples, simulatedDraft } from '../apps/crm/preview/examples.js';
import { page } from '../apps/crm/preview/page.js';

const now = Date.parse('2026-12-15T10:00:00Z');
const host = '127.0.0.1';
const port = 4317;
const origin = 'http://' + host + ':' + port;
const css = await readFile(new URL('../apps/crm/preview/style.css', import.meta.url));
const cluster = await MongoMemoryReplSet.create({ replSet: { count: 1, ip: host } });
const client = await MongoClient.connect(cluster.getUri());
const store = briefStore(client.db('crm_research_synthetic'));

async function refresh(example, row, action) {
  const reset = action === 'reset';
  const previous = row?.brief;
  const start = reset ? now + example.hours * 3600000 : row.start;
  const answers = { ...example.answers };

  if (action === 'update') {
    answers.authority = 'Director joins the next call to approve a pilot.';
    answers.budget = '£4,500 implementation ceiling. Monthly service needs separate approval.';
  } else if (!reset && previous) {
    Object.assign(answers, previous.facts);
  }

  const updated = await store.refresh({
    ...example, answers, cancelled: action === 'cancel',
    start: action === 'move' ? start + 86400000 : start,
    revision: (row?.revision ?? 0) + 1,
  }, now, simulatedDraft);

  await store.prepareReminder(example.id, updated.revision, now);
}

for (const example of examples) {
  await refresh(example, null, 'reset');
}

async function handle(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');

  if (req.headers.host !== host + ':' + port || !['GET', 'POST'].includes(req.method)) {
    return res.writeHead(403).end();
  }

  if (req.url === '/style.css' && req.method === 'GET') {
    return res.writeHead(200, { 'Content-Type': 'text/css' }).end(css);
  }

  const item = req.url === '/' ? examples[0] : examples.find((entry) => req.url === '/' + entry.id);

  if (!item) {
    return res.writeHead(404).end();
  }

  const row = await store.read(item.id);
  const html = { 'Content-Type': 'text/html; charset=utf-8' };

  if (req.method === 'GET') {
    return res.writeHead(200, html).end(page(row));
  }

  if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/x-www-form-urlencoded' ||
      !/^\d{1,4}$/.test(req.headers['content-length'] || '')) {
    return res.writeHead(403).end();
  }

  let body = '';

  for await (const part of req) {
    body += part;
  }

  const fields = new URLSearchParams(body);
  const action = fields.get('action');

  if (fields.get('revision') !== String(row.revision) || (row.cancelled && action !== 'reset')) {
    return res.writeHead(409, html).end(page(row, 'The call has changed. Review the latest version.'));
  }

  if (action === 'override') {
    const reason = fields.get('reason');
    const offer = fields.get('offer');

    if (!reason?.trim() || reason.length > 240 || !Object.hasOwn(offers, offer)) {
      return res.writeHead(400, html).end(page(row, 'Choose a service and add a short reason for the change.'));
    }

    await store.override(item.id, row.revision, offer, reason, now);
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
  await cluster.stop();
}

server.on('error', async () => {
  console.error('Unable to start the local preview. Check port ' + port + '.');
  await stop();
  process.exitCode = 1;
});
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
server.listen(port, host, () => console.log('Synthetic call briefs at ' + origin));
