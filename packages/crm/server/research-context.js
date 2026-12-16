import { codesOnly, descriptionSources, drawingFields, estimates, fieldSources, questions } from '../../../lib/drawing-questions.js';
import { funding, outcome, rate, timing, workflows } from '../../../lib/workflow-questions.js';
import { auditPackages } from './offers.js';

export const needLabels = {
  drawings: 'Finding drawings',
  priorities: 'Comparing practice priorities',
  rekeying: 'Transferring data between systems',
  unknown: 'Needs discovery',
};

export const ownerLabels = {
  role: 'Role',
  authority: 'Who approves spending',
  pain: 'Problem to explore',
  tools: 'Tools in use',
  budget: 'Budget and conditions',
  notes: 'Private research notes',
};

export function ownerInput(fields) {
  const result = {};
  const audit = fields.get('audit');

  if (fields.getAll('audit').length > 1 || (audit && !auditPackages.some((item) => item.id === audit))) {
    return null;
  }

  if (audit) {
    result.audit = audit;
  }

  const limit = fields.get('setupLimit');

  if (fields.getAll('setupLimit').length > 1 || (limit && !/^\d{1,8}$/.test(limit))) {
    return null;
  }

  if (limit) {
    result.setupLimit = Number(limit) * 100;
  }

  for (const key of ['need', ...Object.keys(ownerLabels)]) {
    const values = fields.getAll(key);
    const value = values[0]?.trim();

    if (values.length > 1 || (value && (value.length > 500 ||
        (key === 'need' && !Object.hasOwn(needLabels, value))))) {
      return null;
    }

    if (value) {
      result[key] = value;
    }
  }

  return result;
}

function selected(values, options) {
  if (!Array.isArray(values) || values.length > 12) {
    return [];
  }

  return values.filter((value) => options.includes(value) && value !== 'Other');
}

function workload(kind, raw) {
  const drawing = kind === 'detail';
  const fields = drawing ? estimates : [...workflows[kind].numbers, rate].map(([key, , max]) => ({ key, max }));
  const numbers = {};

  for (const { key, max } of fields) {
    const value = raw[key];

    if (typeof value === 'string' && /^\d{1,6}(\.\d{1,2})?$/.test(value) && Number(value) <= max &&
        (!(drawing || key === 'frequency') || Number.isInteger(Number(value)))) {
      numbers[key] = Number(value);
    }
  }

  const { hours, minutes, target, searches, frequency } = numbers;
  const baseline = kind === 'audit' ? hours : minutes;
  const count = drawing ? searches : frequency;
  const recovered = drawing ? minutes - target : target;
  const weekly = kind === 'audit' ? recovered : count * recovered / 60;

  if (!(baseline >= target) || !Number.isFinite(weekly)) {
    return null;
  }

  const annual = weekly * 46;
  const assumption = kind === 'audit'
    ? target + ' of ' + hours + ' team hours recovered per week'
    : count + ' runs per week × ' + recovered + ' minutes recovered per run (currently ' + minutes + ')';

  return {
    assumption, hours: annual, rate: numbers.rate ?? null,
    value: numbers.rate === undefined ? null : annual * numbers.rate,
  };
}

// Only known choices and bounded numbers cross the questionnaire boundary.
export function qualify(kind, raw) {
  if (!['detail', 'general', 'audit'].includes(kind) || raw?.kind !== kind) {
    return null;
  }

  const config = workflows[kind];
  const options = config ? [config.context, config.impact, outcome, timing, funding] : questions;
  const facts = {};
  const evidence = [];
  const prompts = [];

  for (const { key, label, choices } of options) {
    if (choices.includes(raw[key]) && raw[key] !== 'Other') {
      evidence.push([label, raw[key]]);

      if (key === 'impact') {
        facts.pain = raw[key];
      } else if (key === 'storage') {
        facts.tools = raw[key];
      } else if (key === 'budget') {
        facts.budget = raw[key];
      }
    }
  }

  if (config) {
    const steps = selected(raw.steps, config.options);
    const tools = selected(raw.tools, config.tools);

    if (tools.length) {
      facts.tools = tools.join(', ');
      evidence.push(['Tools', facts.tools]);
    }

    if (steps.length) {
      evidence.push(['Selected standard tasks', steps.join(' → ')]);
      prompts.push('Could you walk me through “' + steps[0] + '” and what happens next?');
    }

    const extraction = steps.indexOf('Extract information');

    if (kind === 'audit' && steps.length && steps[0] === raw.steps[0]) {
      facts.need = steps[0] === 'Finding drawings' ? 'drawings' : 'priorities';
      facts.pain = [steps[0], facts.pain].filter(Boolean).join(' · ');
    } else if (extraction >= 0 &&
        steps.slice(extraction + 1).some((step) => ['Update spreadsheet', 'Update CRM'].includes(step))) {
      facts.need = 'rekeying';
      facts.pain = facts.pain || 'Extracting and updating information';
    }
  } else {
    const descriptions = selected(raw.descriptions, descriptionSources);
    const fields = raw.folders || raw.file
      ? [...selected(raw.folders, drawingFields), ...selected(raw.file, drawingFields)] : drawingFields;

    if (facts.pain && facts.pain !== 'Little impact') {
      facts.need = 'drawings';
    }

    if (Array.isArray(raw.sources) && raw.sources.length <= drawingFields.length * 2) {
      for (const entry of raw.sources) {
        const locations = selected(entry?.locations, fieldSources);

        if (fields.includes(entry?.field) && locations.length) {
          evidence.push([entry.field, locations.join(', ')]);
        }
      }
    }

    if (descriptions.length) {
      evidence.push(['Search descriptions', descriptions.join(', ')]);
    }

    if (descriptions.includes(codesOnly)) {
      prompts.push('Could a register link a drawing code to a description someone would search for?');
    }

    if (evidence.some(([, value]) => value.includes('Issue sheet'))) {
      prompts.push('Can we compare an issue sheet entry with the latest drawing revision?');
    }

    if (raw.format === 'Scanned PDF or image') {
      prompts.push('Could we test text recognition on a redacted sheet?');
    }
  }

  const auditTasks = kind === 'audit' ? [...new Set(selected(raw.steps, config.options))] : [];

  return { facts, evidence, prompts, auditTasks, capacity: workload(kind, raw) };
}

export function combineContext(guest, owner, checked) {
  const { notes, audit, setupLimit, ...corrections } = owner;
  const answers = { ...guest.facts, ...corrections, checked, source: 'Questionnaire and owner review' };
  const differences = Object.keys(corrections).filter((key) =>
    guest.facts[key] && guest.facts[key] !== corrections[key]
  );

  return {
    answers,
    context: { guest, owner: { ...corrections, audit, setupLimit, notes: notes || '' }, differences },
  };
}
