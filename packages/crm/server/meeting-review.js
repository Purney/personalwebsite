import { createHash } from 'node:crypto';
import { classifyExcerpts, researchModel, validateFacts } from './research-ai.js';

export function excerptKey(call) {
  const lines = call.lines.map(({ speaker, time, text }) => ({ speaker, time, text }));
  return createHash('sha256').update(JSON.stringify([researchModel, 'v1', call.id, lines])).digest('hex');
}

export function reviewExcerpts(call, result) {
  const facts = validateFacts(result, call.lines);

  if (!facts || facts.some(({ line }) => call.lines[line].speaker !== call.guest)) {
    return null;
  }

  const decisions = new Set(facts.map((fact) => fact.label)
    .filter((label) => ['Won', 'Lost', 'Follow-up'].includes(label)));

  return {
    key: excerptKey(call), facts: facts.filter((fact) => fact.label !== 'Ignore'),
    suggested: decisions.size === 1 ? [...decisions][0] : 'Unclear',
  };
}

// Keep transcript text transient. Fail the entire review if any chunk is incomplete.
export async function classifyMeeting(call, options) {
  if (!call.guest || !Array.isArray(call.lines) || !call.lines.length || call.lines.length > 120 ||
      call.lines.some((entry) => entry.speaker !== call.guest || typeof entry.text !== 'string' ||
        !entry.text.trim() || entry.text.length > 500)) {
    return null;
  }

  const classify = classifyExcerpts(options);
  const facts = [];

  for (let start = 0; start < call.lines.length; start += 12) {
    const chunk = await classify(call.lines.slice(start, start + 12).map((entry) => entry.text));

    if (!chunk) {
      return null;
    }

    facts.push(...chunk.map(({ line, label }) => ({ line: line + start, label })));
  }

  return reviewExcerpts(call, { facts });
}
