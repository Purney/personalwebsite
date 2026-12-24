import { boundedText } from '../../../packages/crm/server/recording-review.js';
import { MongoClient } from 'mongodb';
import { hostedBoard } from '../preview/pipeline-store.js';
import { calls, meetingInbox } from '../preview/meetings.js';
import { examples } from '../preview/examples.js';
import { ownerPage } from './dashboard.js';
import { meetingView } from './pipeline/meetings.js';
import { pipelineStyles, pipelineView } from './pipeline/view.js';
import { activeJourney } from '../../../packages/crm/server/journey-fixture.js';
import { engagementView } from './projects/workspace.js';

let client;

export function sampleWorkspace(id) {
  if (!calls.some((item) => item.id === id)) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
  }

  const { board, act } = activeJourney();
  act('pay-2');
  act('ticket', { id: 'example', subject: 'Issue sheet update' });
  act('reserve', { minutes: '85', ref: 'A' });
  const content = meetingView(board, id) + engagementView(board, id, true);
  return ownerPage(content.replaceAll('href="/pipeline/', 'href="/crm?meeting='), pipelineStyles);
}

export function connectBoard() {
  const uri = process.env.CRM_REHEARSAL_URI;

  if (!uri?.startsWith('mongodb+srv://') ||
      [process.env.CRM_AUTH_URI, process.env.CRM_RECORDS_URI, process.env.MONGODB_URI].includes(uri)) {
    throw new Error('Missing rehearsal-only credentials');
  }

  client ??= new MongoClient(uri, { tls: true, maxPoolSize: 3, serverSelectionTimeoutMS: 5000 });
  return hostedBoard(client.db('crm_rehearsal'));
}

export async function reviewWorkspace(request, id, connect) {
  const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' };
  const reject = (status) => new Response(null, { status, headers });
  const meeting = calls.some((item) => item.id === id);

  if (!meeting && !examples.some((item) => item.id === id)) {
    return reject(404);
  }

  if (request.method === 'POST') {
    if (request.headers.get('content-type') !== 'application/x-www-form-urlencoded' ||
        !/^\d{1,4}$/.test(request.headers.get('content-length') ?? '')) {
      return reject(400);
    }

    const body = await boundedText(request.body, 9999).catch(() => null);

    if (body === null) {
      return reject(400);
    }

    const fields = new URLSearchParams(body);
    const status = await (await connect()).change(id, fields);

    if (status !== 303) {
      return reject(status);
    }

    return new Response(null, { status, headers: { ...headers, Location: '/crm?work=' + id } });
  }

  const board = await (await connect()).read();
  const content = meeting ? meetingView(board, id, true) : pipelineView(board, id, true, meetingInbox(board));
  const markup = content.replaceAll('href="/pipeline/', 'href="/crm?work=')
    .replaceAll('action="/pipeline/', 'action="/crm?work=')
    .replaceAll('href="/demo-', 'href="/crm?research=demo-')
    .replaceAll('href="/"', 'href="/crm"').replace('Local simulation', 'Owner rehearsal');

  return ownerPage(markup, pipelineStyles);
}
