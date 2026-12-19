// Internal, indicative GBP prices in pence. Never use a research brief to issue a quote.
export const pricingVersion = '2026-12-15.1';
const minimum = 275000;
const monthly = 35000;

// Keep the first-year total unchanged. Round the optional uplift down to whole pounds.
export function serviceSplit(setup, service) {
  const uplift = Math.floor((setup - minimum) / 2400) * 100;

  if (!Number.isSafeInteger(setup) || service !== monthly || uplift <= 0) {
    return null;
  }

  return { setup: setup - 12 * uplift, monthly: service + uplift };
}

export const auditPackages = Object.freeze([
  Object.freeze({
    id: 'essential-audit', name: 'Essential Audit', fee: 149500,
    scope: 'Prioritise up to three workflows using up to ten representative files.',
  }),
  Object.freeze({
    id: 'discovery-sprint', name: 'Discovery Sprint', fee: 459500,
    scope: 'Compare variations across teams, with up to three workflows and 30 files.',
  }),
  Object.freeze({
    id: 'validation-programme', name: 'Validation Programme', fee: 695000,
    scope: 'Test feasibility with one prototype, up to four workflows and 50 samples.',
  }),
]);

function auditGuide(guest, review) {
  const count = guest?.auditTasks?.length ?? 0;
  const selected = auditPackages.find((item) => item.id === review) ?? auditPackages[0];
  const tooBroad = count > (selected.id === 'validation-programme' ? 4 : 3);
  const alternatives = auditPackages.filter((item) => item !== selected &&
    count <= (item.id === 'validation-programme' ? 4 : 3));

  if (guest?.auditTasks?.includes('Finding drawings')) {
    alternatives.unshift({
      name: 'Technical Document Search', fee: minimum, monthly,
      scope: 'Consider implementing search directly if finding issued details is the clear priority.',
    });
  }

  return {
    version: pricingVersion,
    name: selected.name,
    minimum: auditPackages[0].fee,
    suggested: tooBroad ? null : selected.fee,
    rationale: tooBroad
      ? 'Narrow the workflow list before selecting a fixed package.'
      : selected.scope,
    alternatives,
    question: 'Do they need a shortlist, deeper evidence across teams or a working prototype?',
  };
}

export function priceGuide(offer, context, capacity) {
  if (offer === 'audit') {
    return auditGuide(context?.guest, context?.owner?.audit);
  }

  if (offer !== 'detail' && offer !== 'general') {
    return null;
  }

  const value = capacity?.value;
  const pence = Number.isFinite(value) && value >= 0 ? Math.round(value * 100) : null;
  const annual = Number.isSafeInteger(pence) ? pence : null;
  const target = annual === null ? null : Math.round(annual / 5);
  const service = 12 * monthly;
  const suggested = target === null ? minimum : Math.max(minimum, target - service);
  const year = suggested + service;
  let warning = '';

  if (annual === null) {
    warning = 'Confirm the workload and hourly cost before making a business case.';
  } else if (annual < year) {
    warning = 'The estimated annual capacity value is below setup plus 12 months of service. Check other benefits before proposing implementation.';
  } else if (target < year) {
    warning = 'The minimum exceeds the 20% target. Confirm whether the wider benefits justify the cost.';
  }

  const ceiling = context?.owner?.setupLimit;
  const gap = Number.isSafeInteger(ceiling) && ceiling >= 0 ? Math.max(0, suggested - ceiling) : null;
  const pricing = {
    version: pricingVersion, minimum, suggested, monthly, year, warning, annual, target, service,
    deposit: Math.floor(suggested / 2), balance: Math.ceil(suggested / 2), gap,
  };

  if (offer === 'general') {
    return {
      ...pricing, name: 'Workflow Automation', alternatives: [],
      rationale: 'Check how often the proposed workflow can run without manual intervention.',
      question: 'Which systems need to connect, and how often do exceptions need a person?',
    };
  }

  const check = context?.guest?.evidence?.some(([label, value]) =>
    label === 'Search descriptions' && value === 'Nowhere – just codes'
  );

  return {
    ...pricing, name: 'Technical Document Search',
    rationale: 'Confirm the search scope with a sample archive and check how much redraw time the team could recover.',
    question: check
      ? 'Can an issue sheet link each code to a searchable description, or will the archive need manual labelling?'
      : 'Can one issue sheet and a sample drawing reliably identify the right revision and description?',
    alternatives: [{
      ...auditPackages[0],
      scope: 'Consider a diagnostic first if the practice is unsure which workflow causes the most rework.',
    }],
  };
}
