import { funding, outcome, rate, timing, validStep, workflows } from '@/lib/workflow-questions';
import { requireBooking } from './security';

const suggestions = new Map([
  ['Finding drawings', 'Show a search from a remembered detail to the source drawing and revision.'],
  ['Issuing drawing sets', 'Show an issue sheet populated from a mock drawing register, with a final sign-off.'],
  ['Checking revisions', 'Compare a register with a sample drawing set and flag mismatched revisions.'],
  ['Chasing approvals', 'Show an overdue approval reminder that stops once the reviewer responds.'],
  ['Writing meeting notes', 'Turn fictional meeting notes into draft actions with owners for review.'],
  ['Project reporting', 'Build a draft status report from a sample project tracker.'],
  ['Timesheets and fees', 'Compare sample timesheets with a fee allowance and flag overruns.'],
  ['Setting up projects', 'Show a project template creating folders and a starter checklist.'],
  ['Extract information', 'Extract fields from a sample enquiry and flag uncertain values for review.'],
  ['Update spreadsheet', 'Show a checked row being added to a sample spreadsheet without duplicate entries.'],
  ['Update CRM', 'Match a sample enquiry to an existing CRM record before updating it.'],
  ['Generate document', 'Populate a sample document from checked fields and preview it for approval.'],
  ['Send confirmation', 'Draft a confirmation from a test record, with review before sending.'],
  ['Request approval', 'Route a sample task to the right reviewer and record the decision.'],
]);

function capacity(kind, answers, config, lines) {
  const numbers = {};

  for (const [key, label, max] of [...config.numbers, rate]) {
    const value = answers[key];

    if (value !== undefined && value !== '') {
      requireBooking(typeof value === 'string' && /^\d{1,6}(\.\d{1,2})?$/.test(value) && Number(value) <= max);
      requireBooking(key !== 'frequency' || Number.isInteger(Number(value)));
      numbers[key] = Number(value);
      lines.push(label + ': ' + value);
    }
  }

  const baseline = kind === 'audit' ? numbers.hours : numbers.minutes;
  requireBooking(
    baseline === undefined || numbers.target === undefined || numbers.target <= baseline,
    400,
    'The time you hope to recover cannot exceed the time currently spent.',
  );

  const multiplier = kind === 'audit' ? 46 : 46 * numbers.frequency / 60;
  const estimates = [];

  for (const [label, amount] of [['Current workload', baseline], ['Target capacity to recover', numbers.target]]) {
    const hours = amount * multiplier;

    if (Number.isFinite(hours)) {
      const formatted = hours.toLocaleString('en-GB', { maximumFractionDigits: 2 });
      const value = numbers.rate === undefined ? '' : ' (£' + Math.round(hours * numbers.rate).toLocaleString('en-GB') + ')';
      estimates.push(label + ': ' + formatted + ' hours/year' + value);
    }
  }

  if (!estimates.length) {
    return 'Confirm weekly workload and a realistic reduction before estimating value.';
  }

  estimates.push('Assumes 46 working weeks. Staff capacity is not a cash saving.');

  if (baseline === undefined || numbers.target === undefined) {
    estimates.push('Confirm both the current time and the target reduction.');
  }

  return estimates.join('\n');
}

export function workflowBriefing(kind, answers) {
  const config = workflows[kind];
  const audit = kind === 'audit';
  const { steps = [], tools = [], otherTools = '', otherIndustry = '' } = answers;
  const lines = [];

  requireBooking(Array.isArray(steps) && steps.length <= 12 && steps.every(validStep));
  requireBooking(!audit || new Set(steps.map((step) => step.trim().toLowerCase())).size === steps.length);
  requireBooking(Array.isArray(tools) && tools.length <= config.tools.length && tools.every((tool) => config.tools.includes(tool)));
  requireBooking(!otherTools || validStep(otherTools), 400, 'Please use short tool names without links or email addresses.');
  requireBooking(!otherIndustry || (!audit && answers.industry === 'Other' && validStep(otherIndustry)));

  if (steps.length) {
    lines.push(config.list + ': ' + steps.join(audit ? ' > ' : ' → '));
  }

  const software = [...tools, otherTools].filter(Boolean).join(', ');

  if (software) {
    lines.push('Tools: ' + software);
  }

  for (const { key, label, choices } of [config.context, config.impact, outcome, timing, funding]) {
    const value = answers[key];

    if (value !== undefined && value !== '') {
      requireBooking(choices.includes(value));
      lines.push(label + ' ' + (key === 'industry' && otherIndustry ? otherIndustry : value));
    }
  }

  const estimate = capacity(kind, answers, config, lines);
  requireBooking(lines.length, 400, 'Answer at least one question or skip for now.');

  const example = audit ? steps[0] : steps.find((step) => suggestions.has(step));
  const focus = suggestions.get(example) || (audit
    ? 'Map the top practice challenge and show one handover with a human approval point.'
    : 'Walk through a fictional input and show the first repeatable step with a checked result.');
  const prompts = [
    audit
      ? 'Which part of ' + (steps[0] || 'the most time-consuming task') + ' gets repeated and who signs it off?'
      : 'What starts ' + (steps[0] || 'the workflow') + ' and how do you know the final step succeeded?',
    software ? 'Which of these tools owns the source record, and who can approve access? ' + software : 'Which system holds the original record?',
    answers.impact ? 'What did the last incident cost in time or rework? Ask about “' + answers.impact + '”.' : 'What happens when the process fails?',
    answers.outcome ? 'How would the team measure “' + answers.outcome + '” in a pilot?' : 'What result would justify a pilot?',
  ];

  return [
    ...lines,
    'Annual estimate\n' + estimate,
    'Potential automation and demo focus\n' + focus,
    'Readiness and possible blockers\n' + (answers.timing || 'Timing unknown') + ' · ' + (answers.funding || 'Approval process unknown'),
    'Confirm ownership, permissions and any manual checks that must remain.',
    'Suggested questions\n' + prompts.join('\n'),
  ];
}
