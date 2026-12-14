export function toNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export const retrievalFields = [
  { key: 'people', label: 'People searching', example: 20, max: 10000, step: 1 },
  { key: 'searches', label: 'Weekly searches per person', example: 5, max: 1000, step: 0.1 },
  { key: 'minutes', label: 'Minutes saved per search', example: 10, max: 480, step: 0.1 },
  { key: 'weeks', label: 'Working weeks per year', example: 46, max: 52, step: 1 },
  { key: 'rate', label: 'Hourly staff cost (£)', example: 45, max: 10000, step: 0.01 },
];

export function calculateRetrieval(inputs) {
  const values = {};

  for (const { key, max, step } of retrievalFields) {
    const raw = inputs[key];
    const number = toNumber(raw, NaN);

    if (!['number', 'string'].includes(typeof raw) || !String(raw).trim() ||
      !Number.isFinite(number) || number < 0 || number > max ||
      Math.abs(number / step - Math.round(number / step)) > 1e-8) {
      return null;
    }

    values[key] = number;
  }

  const hours = values.people * values.searches * values.minutes * values.weeks / 60;

  return { hours, value: hours * values.rate };
}

export function calculateWorkflow(workflow) {
  const hours = Math.max(0, toNumber(workflow.hoursPerOccurrence));
  const occurrences = Math.max(0, toNumber(workflow.occurrencesPerMonth));
  const people = Math.max(1, toNumber(workflow.people, 1));
  const hourlyCost = Math.max(0, toNumber(workflow.hourlyCost));
  const reduction = clamp(toNumber(workflow.reductionPercent), 0, 90) / 100;
  const confidence = clamp(toNumber(workflow.confidence, 0.65), 0, 1);
  const annualHours = hours * occurrences * people * 12;
  const currentAnnualCost = annualHours * hourlyCost;
  const possibleReleasedHours = annualHours * reduction;
  const possibleAnnualCapacityValue = possibleReleasedHours * hourlyCost;
  return {
    annualHours,
    currentAnnualCost,
    possibleReleasedHours,
    possibleAnnualCapacityValue,
    confidenceAdjustedPlanningValue: possibleAnnualCapacityValue * confidence,
  };
}

export function calculateTotals(workflows) {
  return workflows.reduce((totals, workflow) => {
    const result = workflow.results || calculateWorkflow(workflow);
    for (const key of Object.keys(totals)) totals[key] += result[key];
    return totals;
  }, {
    annualHours: 0,
    currentAnnualCost: 0,
    possibleReleasedHours: 0,
    possibleAnnualCapacityValue: 0,
    confidenceAdjustedPlanningValue: 0,
  });
}
