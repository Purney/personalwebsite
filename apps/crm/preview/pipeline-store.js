import { requireSynthetic } from '../../../packages/crm/server/research-briefs.js';
import { pipelineExamples, simulate } from './pipeline.js';

export async function pipelineStore(db) {
  requireSynthetic(db);

  const boards = db.collection('pipeline_rehearsal');
  const key = { _id: 'example-board' };
  await boards.updateOne(key, { $setOnInsert: pipelineExamples() }, { upsert: true });

  async function read() {
    return boards.findOne(key);
  }

  async function change(id, fields) {
    const board = await read();
    const revision = board.revision;

    if (fields.size !== 2 || fields.get('revision') !== String(revision)) {
      return 409;
    }

    if (!simulate(board, id, fields.get('action'))) {
      return 400;
    }

    const result = await boards.replaceOne({ ...key, revision }, board);
    return result.modifiedCount === 1 ? 303 : 409;
  }

  return { read, change };
}
