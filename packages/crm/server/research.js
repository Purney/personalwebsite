import { calculateWorkflow } from '../../../lib/roi-calculations.js';

export const offers = Object.freeze({
  detail: 'Technical document search',
  audit: 'Architecture automation audit',
  general: 'Workflow automation',
  discovery: 'Discovery only',
});

const needs = {
  drawings: ['detail', 'Find a past detail from a description and trace it back to the issued drawing.',
    'Where do the project number, drawing title and revision appear across folders, title blocks and issue sheets?'],
  priorities: ['audit', 'Compare recurring bottlenecks before choosing the first process to automate.',
    'Which process causes the most rework, and who could walk us through the last example?'],
  rekeying: ['general', 'Map one repeated transfer between systems and agree how to handle exceptions.',
    'Which fields are copied, and what should happen when the two systems disagree?'],
};

export function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
}

function normal(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function companyMatch(lead, candidates) {
  const number = normal(lead.number);
  const domain = normal(lead.domain);
  const matches = candidates.filter((item) =>
    (number && normal(item.number) === number) || (domain && normal(item.domain) === domain)
  );
  const firm = matches[0];

  if (matches.length !== 1 || !validDate(firm.checked) || !firm.source ||
      !/^[a-z0-9]{8}$/.test(normal(firm.number)) ||
      (number && normal(firm.number) !== number) || (domain && normal(firm.domain) !== domain)) {
    return null;
  }

  const filings = firm.filings.filter((item) => normal(item.number) === normal(firm.number) &&
    item.source && validDate(item.checked) && validDate(item.from) && validDate(item.to) &&
    item.from <= item.to && item.to <= item.checked
  ).sort((a, b) => b.to.localeCompare(a.to) || b.checked.localeCompare(a.checked));
  const latest = filings[0];
  const conflict = filings.some((item) => item.to === latest.to &&
    (item.turnover !== latest.turnover || item.currency !== latest.currency));

  const turnover = latest && !conflict && Number.isFinite(latest.turnover) && latest.turnover >= 0 &&
    ['GBP', 'EUR', 'USD'].includes(latest.currency) ? latest.turnover : null;

  return {
    name: firm.name, number: firm.number, domain: firm.domain, source: firm.source, checked: firm.checked,
    filing: latest ? {
      from: latest.from, to: latest.to, checked: latest.checked, source: latest.source,
      currency: turnover === null ? null : latest.currency, turnover, conflict,
    } : null,
  };
}

export function estimate(answers) {
  const { people, times, minutes, rate, reduction } = answers;
  const values = [people, times, minutes, rate, reduction];
  const limits = [10000, 10000, 1440, 10000, 90];

  if (!Number.isInteger(people) || people < 1 ||
      values.some((v, i) => !Number.isFinite(v) || v < 0 || v > limits[i])) {
    return null;
  }

  const result = calculateWorkflow({
    people, occurrencesPerMonth: times, hoursPerOccurrence: minutes / 60,
    hourlyCost: rate, reductionPercent: reduction,
  });

  return {
    people, times, minutes, rate, reduction,
    hours: result.possibleReleasedHours, value: result.possibleAnnualCapacityValue,
  };
}

// The offline provider sees controlled categories only. Treat its output as untrusted.
export function research(lead, candidates, answers, draft) {
  const company = companyMatch(lead, candidates);
  const supplied = validDate(answers.checked) && answers.source ? answers : {};
  const facts = {};

  for (const key of ['role', 'authority', 'pain', 'tools', 'budget']) {
    const value = supplied[key];

    if (typeof value === 'string' && value.trim() && value.length <= 500) {
      facts[key] = value.trim();
    }
  }

  const need = typeof supplied.need === 'string' && Object.hasOwn(needs, supplied.need) && facts.pain ? supplied.need : null;
  const [offer, rationale, question] = need ? needs[need] :
    ['discovery', 'There is too little evidence to recommend a service.', 'What task prompted you to book a call?'];
  const questions = [question];
  const topics = ['workflow'];

  if (!company) {
    topics.push('identity');
    questions.push('Which legal entity and website should we use for this project?');
  }

  if (!facts.authority) {
    topics.push('authority');
    questions.push('Who would approve the work and the monthly service?');
  }

  if (!facts.budget) {
    topics.push('value');
    questions.push('What would a worthwhile result be worth to the practice?');
  }

  const capacity = estimate(supplied);
  topics.push('measurement');

  if (!capacity) {
    questions.push('How many people do this, how often, and how long does it take each time?');
  } else {
    questions.push('Can we time one real example and check how much of that time is recoverable?');
  }

  const confidence = !need ? 'Low' : company && facts.tools ? 'High' : 'Medium';
  const evidence = need ? ['pain'] : [];

  if (confidence === 'High') {
    evidence.push('tools', 'company');
  }

  let accepted = false;

  if (draft && need) {
    try {
      const result = draft({ need, evidence: [...evidence] });
      accepted = result?.offer === offer && result.confidence === confidence &&
        Array.isArray(result.evidence) && result.evidence.length === evidence.length &&
        evidence.every((key) => result.evidence.includes(key)) &&
        Object.keys(result).every((key) => ['offer', 'confidence', 'evidence'].includes(key));
    } catch {
      accepted = false;
    }
  }

  return {
    company, facts, capacity, questions, topics,
    source: supplied.source || null, checked: supplied.checked || null,
    recommendation: { offer, confidence, rationale, evidence, accepted },
  };
}
