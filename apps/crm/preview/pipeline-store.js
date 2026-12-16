import { requireSynthetic } from '../../../packages/crm/server/research-briefs.js';
import { pipelineExamples, simulate } from './pipeline.js';
import { changeMeeting } from './meetings.js';
import { updateEngagement } from '../app/projects/workspace.js';

export async function pipelineStore(db) {
  requireSynthetic(db);
  return boardStore(db);
}

export async function hostedBoard(db) {
  if (db.databaseName !== 'crm_rehearsal' || !db.client.options.srvHost || !db.client.options.tls ||
      db.client.options.tlsAllowInvalidCertificates || db.client.options.tlsAllowInvalidHostnames) {
    throw new Error('Dedicated rehearsal database required');
  }

  return boardStore(db);
}

async function boardStore(db) {
  const boards = db.collection('pipeline_rehearsal');
  const key = { _id: 'example-board' };
  await boards.updateOne(key, { $setOnInsert: pipelineExamples() }, { upsert: true });

  async function read() {
    return boards.findOne(key);
  }

  async function change(id, fields) {
    const board = await read();
    const revision = board.revision;

    const engagement = fields.get('action')?.startsWith('work-');

    if ((!engagement && fields.size !== 2) || new Set(fields.keys()).size !== fields.size || fields.get('revision') !== String(revision)) {
      return 409;
    }

    if (engagement) {
      if (!updateEngagement(board, id, fields)) {
        return 400;
      }
    } else if (id.startsWith('demo-call-')) {
      if (!changeMeeting(board, id, fields.get('action'))) {
        return 400;
      }

      board.revision++;
    } else if (!simulate(board, id, fields.get('action'))) {
      return 400;
    }

    const result = await boards.replaceOne({ ...key, revision }, board);
    return result.modifiedCount === 1 ? 303 : 409;
  }

  return { read, change };
}
