import { offers } from './research.js';

const meetingTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London', dateStyle: 'full', timeStyle: 'short',
});

const talkingPoints = {
  detail: [
    'Walk through a recent search from a remembered detail to the issued drawing.',
    'Check how the team confirms it has the right revision.',
  ],
  general: [
    'Follow one task across the tools the team uses.',
    'Identify a repeated step and the exceptions that need human review.',
  ],
  audit: [
    'Compare two recurring bottlenecks and their impact on delivery.',
    'Agree which process to observe first and who can demonstrate it.',
  ],
  discovery: [
    'Confirm the organisation and what prompted the call.',
    'Ask for a recent example and agree what a useful outcome would look like.',
  ],
};

// Only render approved copy. Never interpolate model text, notes, answers or decision reasons.
export function ownerDraft(row) {
  if (row?.reminder?.state !== 'draft' || !row.brief || row.cancelled) {
    return row;
  }

  const choice = row.override?.offer ?? row.brief.recommendation?.offer;
  const offer = typeof choice === 'string' && Object.hasOwn(offers, choice) ? choice : 'discovery';
  const company = typeof row.practice === 'string' &&
    /^[\p{L}\p{N}][\p{L}\p{N} &'’(),-]{0,99}$/u.test(row.practice) ? row.practice : 'Confirm company in CRM';
  const points = [...talkingPoints[offer]];

  if (offer === 'detail' && row.context?.guest.evidence.some(([, value]) => value.includes('Issue sheet'))) {
    points[1] = 'Compare one issue sheet entry with the drawing title block and revision.';
  }

  if (row.context?.differences?.length) {
    points.push('Resolve the differences flagged in the private brief.');
  } else if (row.brief.capacity) {
    points.push('Check the workload and time-saving assumptions against a typical week.');
  }

  const body = [
    company, meetingTime.format(row.start) + ' UK time',
    'Suggested service · ' + offers[offer], '', 'Points to cover',
    ...points.map((point) => '• ' + point), '', 'Review the private brief',
    'https://www.william-purnell.com/crm',
  ].join('\n');

  return {
    ...row,
    reminder: { ...row.reminder, subject: 'Your discovery call brief is ready', body },
  };
}
