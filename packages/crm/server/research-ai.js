// Integer micro-USD. Reserve more than a full Luna context at the cache-write rate
// plus 400 output tokens. Keep the reservation when billing is uncertain.
export const monthlyLimit = 20000000;
export const reserveCost = 150000;
const outputLimit = 400;
export const researchModel = 'gpt-6-luna';
const needs = ['drawings', 'priorities', 'rekeying'];
const evidenceKeys = ['pain', 'tools', 'company'];
const topics = ['workflow', 'identity', 'authority', 'value', 'measurement'];

function requestBody(input) {
  if (!input || Object.keys(input).length !== 3) {
    return null;
  }

  const { need, evidence, questions } = input;

  if (!needs.includes(need) || !Array.isArray(evidence) || !evidence.includes('pain') ||
      !Array.isArray(questions) || !questions.includes('workflow') ||
      evidence.length > evidenceKeys.length || questions.length > topics.length ||
      new Set(evidence).size !== evidence.length || new Set(questions).size !== questions.length ||
      ![1, 3].includes(evidence.length) ||
      !evidence.every((key) => evidenceKeys.includes(key)) || !questions.every((key) => topics.includes(key))) {
    return null;
  }

  return {
    model: researchModel, store: false, max_output_tokens: outputLimit, reasoning: { effort: 'none' },
    instructions: [
      'Recommend detail for finding drawings, audit for comparing priorities, general for rekeying.',
      'Cite all supplied evidence keys. Confidence is High with all three keys, otherwise Medium.',
      'Choose the most useful opening question from the available topics.',
      'Prefer identity when ambiguous. Consider authority, workflow, value and measurement.',
      'Never infer purchasing power from company data.',
    ].join(' '),
    input: JSON.stringify({ need, evidence: [...evidence], questions: [...questions] }),
    text: {
      format: {
        type: 'json_schema', name: 'call_fit', strict: true,
        schema: {
          type: 'object', additionalProperties: false,
          required: ['offer', 'confidence', 'evidence', 'first'],
          properties: {
            offer: { type: 'string', enum: ['detail', 'audit', 'general'] },
            confidence: { type: 'string', enum: ['High', 'Medium'] },
            evidence: { type: 'array', items: { type: 'string', enum: evidenceKeys } },
            first: { type: 'string', enum: topics },
          },
        },
      },
    },
  };
}

async function limitedResult(response) {
  if (response.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    throw new Error('Unexpected response type');
  }

  const chunks = [];
  let size = 0;

  for await (const chunk of response.body) {
    size += chunk.byteLength;

    if (size > 65536) {
      throw new Error('Research response too large');
    }

    chunks.push(chunk);
  }

  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function charge(usage) {
  const input = usage?.input_tokens;
  const output = usage?.output_tokens;

  if (!Number.isSafeInteger(input) || input < 1 || input > 1050000 ||
      !Number.isSafeInteger(output) || output < 1 || output > outputLimit) {
    return reserveCost;
  }

  return Math.ceil((input + output * 4) / 8);
}

// Inject one shared durable collection for all CRM workers. No credentials are loaded by the preview.
export function openAiDraft({ budget, apiKey, request = fetch, clock = Date.now }) {
  return async (input) => {
    const body = requestBody(input);

    if (!body || !apiKey || !budget) {
      return null;
    }

    const month = new Date(clock()).toISOString().slice(0, 7);
    const key = { _id: 'crm-openai-' + month };
    const writeConcern = { w: 'majority' };

    try {
      await budget.updateOne(key, { $setOnInsert: { committed: 0, calls: 0 } }, { upsert: true, writeConcern });
      const hold = await budget.updateOne(
        { ...key, committed: { $gte: 0, $lte: monthlyLimit - reserveCost } },
        { $inc: { committed: reserveCost, calls: 1 } }, { writeConcern }
      );

      if (hold.modifiedCount !== 1) {
        return null;
      }

      const response = await request('https://api.openai.com/v1/responses', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        return null;
      }

      const result = await limitedResult(response);
      const cost = charge(result.usage);

      if (cost < reserveCost) {
        await budget.updateOne(key, { $inc: { committed: cost - reserveCost } }, { writeConcern });
      }

      if (!Array.isArray(result.output) ||
          result.output.some((part) => !['message', 'reasoning'].includes(part.type))) {
        return null;
      }

      const messages = result.output.filter((part) => part.type === 'message');

      if (result.status !== 'completed' || messages?.length !== 1 || messages[0].content?.length !== 1 ||
          messages[0].content[0].type !== 'output_text' ||
          typeof messages[0].content[0].text !== 'string' || messages[0].content[0].text.length > 1024) {
        return null;
      }

      const proposed = JSON.parse(messages[0].content[0].text);

      const expected = { drawings: 'detail', priorities: 'audit', rekeying: 'general' };
      const allowed = JSON.parse(body.input);

      if (!proposed || Object.keys(proposed).length !== 4 || !allowed.questions.includes(proposed.first) ||
          proposed.offer !== expected[allowed.need] ||
          proposed.confidence !== (allowed.evidence.length === 3 ? 'High' : 'Medium') ||
          !Array.isArray(proposed.evidence) || proposed.evidence.length !== allowed.evidence.length ||
          !allowed.evidence.every((key) => proposed.evidence.includes(key))) {
        return null;
      }

      return proposed;
    } catch {
      // Never automatically retry a possibly billed request or log the payload.
      return null;
    }
  };
}
