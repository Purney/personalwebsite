import { descriptionSources, drawingFields, estimates, fieldSources, questions } from '../drawing-questions.js';
import { funding, outcome, rate, timing, workflows } from '../workflow-questions.js';

function choices(list, allowed) {
  if (!Array.isArray(list) || list.length > 20) {
    return [];
  }

  return [...new Set(list.filter((item) => item !== 'Other' && allowed.includes(item)))];
}

// Rebuild from catalogue values at both ends. Never copy raw objects or path order.
export function qualification(kind, raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !['detail', 'general', 'audit'].includes(kind)) {
    return null;
  }

  const result = { kind };
  const flow = workflows[kind];
  const select = flow ? [flow.context, flow.impact, outcome, timing, funding] : questions;
  const metrics = flow ? [...flow.numbers, rate].map(([key, , max]) => ({ key, max })) : estimates;

  for (const { key, choices: allowed } of select) {
    if (raw[key] !== 'Other' && allowed.includes(raw[key])) {
      result[key] = raw[key];
    }
  }

  for (const { key, max } of metrics) {
    const value = raw[key];

    if (typeof value === 'string' && /^\d{1,6}(\.\d{1,2})?$/.test(value) && Number(value) <= max) {
      result[key] = String(Number(value));
    }
  }

  if (flow) {
    result.steps = choices(raw.steps, flow.options);
    result.tools = choices(raw.tools, flow.tools);
  } else {
    result.descriptions = choices(raw.descriptions, descriptionSources);
    const rows = Array.isArray(raw.sources) ? raw.sources.slice(0, 20) : [];
    result.sources = [];

    for (const field of drawingFields) {
      const locations = choices(rows.find((row) => row?.field === field)?.locations, fieldSources);

      if (locations.length) {
        result.sources.push({ field, locations });
      }
    }
  }

  return result;
}
