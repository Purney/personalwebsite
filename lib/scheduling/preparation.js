import { codesOnly, descriptionSources, estimates, fieldSources, maxParts, questions, validLabel } from '@/lib/drawing-questions';
import { calculateRetrieval } from '@/lib/roi-calculations';
import { sendEmail } from '@/lib/mailgun';
import { owner } from './google';
import { queueChange } from './crm-outbox';
import { BookingError, requireBooking } from './security';
import { displayTime, minute } from './times';
import { workflowBriefing } from './workflow-briefing';

const titles = {
  detail: 'Drawing search call',
  audit: 'Architecture audit consultation',
  general: 'Automation discovery call',
};

function sourceText(values, allowed, other = '') {
  requireBooking(Array.isArray(values) && values.length <= allowed.length && values.every((item) => allowed.includes(item)));
  requireBooking(other === '' || (values.includes('Other') && validLabel(other)), 400, 'Use a short source name without links or path separators.');

  return values.map((value) => value === 'Other' && other ? 'Other (' + other.trim() + ')' : value).join(', ');
}

export function preparationLines(answers) {
  requireBooking(answers && typeof answers === 'object' && !Array.isArray(answers));

  // Older drawing forms did not include a kind.
  const kind = answers.kind ?? 'detail';
  requireBooking(typeof kind === 'string' && Object.hasOwn(titles, kind));

  if (kind !== 'detail') {
    return workflowBriefing(kind, answers);
  }

  const { folders = [], file = [], sources = [], descriptions = [] } = answers;
  const lines = [];

  for (const parts of [folders, file]) {
    requireBooking(Array.isArray(parts) && parts.length <= maxParts && parts.every(validLabel));
  }

  const fields = [...new Set([...folders, ...file])];
  const path = [...folders, file.join(' - ')].filter(Boolean).join(' / ');

  if (path) {
    const prefix = folders.length && file.length ? 'Example path' : folders.length ? 'Folders' : 'Filename';
    lines.push(prefix + ': ' + path);
  }

  requireBooking(Array.isArray(sources) && sources.length <= fields.length);
  const seen = new Set();

  for (const source of sources) {
    requireBooking(fields.includes(source?.field) && !seen.has(source.field));
    seen.add(source.field);

    const locations = sourceText(source.locations, fieldSources, source.other);

    if (locations) {
      lines.push(source.field + ' · sources: ' + locations);
    }
  }

  const descriptiveWords = sourceText(descriptions, descriptionSources, answers.descriptionOther);

  if (descriptiveWords) {
    lines.push('Descriptive words: ' + descriptiveWords);
  }

  for (const { key, label, choices } of questions) {
    const choice = answers[key];

    if (choice !== undefined && choice !== '') {
      requireBooking(choices.includes(choice));
      lines.push(label + ' ' + choice);
    }
  }

  const numbers = {};

  for (const { key, label, max } of estimates) {
    const value = answers[key];

    if (value !== undefined && value !== '') {
      requireBooking(typeof value === 'string' && /^\d{1,5}$/.test(value) && Number(value) <= max);
      numbers[key] = Number(value);
      lines.push(label + ': ' + value);
    }
  }

  requireBooking(lines.length, 400, 'Answer at least one question or skip for now.');
  const focus = [];
  const saved = numbers.minutes - numbers.target;

  if (numbers.searches !== undefined && saved > 0) {
    const result = calculateRetrieval({
      people: 1, searches: numbers.searches, minutes: saved, weeks: 46, rate: numbers.rate ?? 0,
    });
    const hours = result.hours.toLocaleString('en-GB', { maximumFractionDigits: 1 });
    const value = numbers.rate === undefined ? '' : ' (£' + Math.round(result.value).toLocaleString('en-GB') + ')';
    focus.push('Target capacity: ' + hours + ' hours/year' + value + ' at 46 working weeks. Validate the target and weeks. This is not a cash saving.');
  } else {
    focus.push('Agree a baseline and target for weekly searches and minutes per search before estimating value.');
  }

  if (answers.format === 'Scanned PDF or image') {
    focus.push('Test text recognition on a redacted sheet and check the extracted revision.');
  }

  if (descriptions.includes(codesOnly)) {
    requireBooking(descriptions.length === 1);
    focus.push('Check whether drawing codes can be matched to a schedule or whether sample details need manual labels.');
  } else if (descriptions.length) {
    focus.push('Try a phrase the team remembers against these sources: ' + descriptiveWords + '. Check whether the result identifies the right detail.');
  } else {
    focus.push('Check where descriptions can be found and whether an issue register could supply missing context.');
  }

  if (sources.some((source) => source.locations.includes('Issue sheet')) || descriptions.includes('Issue sheet')) {
    focus.push('Compare one issue sheet entry with the folder and file names. Check how revisions are recorded.');
  } else if (fields.length) {
    focus.push('Confirm the order of the path and check where the team records revisions.');
  }

  focus.push('Walk through a recent search' + (answers.impact ? ' (' + answers.impact + ')' : '') + '. Agree how to measure ' + (answers.benefit || 'success') + ' in a small pilot.');

  return ['Suggested discussion', ...focus, 'Guest answers (omitted fields are unknown)', ...lines];
}

export async function sendPreparation(db, id, revision, answers, manual = false) {
  const lines = preparationLines(answers);
  const kind = answers.kind ?? 'detail';
  const calls = db.collection('discovery_calls');
  const now = new Date();
  const until = new Date(now.getTime() + 2 * minute);
  const call = await calls.findOneAndUpdate(
    {
      _id: id,
      revision,
      kind,
      state: 'confirmed',
      questions: manual ? 'owner' : { $in: [null, 'client'] },
      starts_at: { $gt: now },
      preparationSent: { $ne: true },
      $or: [{ preparationUntil: null }, { preparationUntil: { $lte: now } }],
    },
    { $set: { preparationUntil: until } },
    { returnDocument: 'after' },
  );
  requireBooking(call, 409, 'Already submitted or appointment changed. Check your latest booking link.');

  const when = displayTime(call.starts_at, 'Europe/London') + ' (UK time)';
  const body = [
    titles[kind] + ' · ' + when,
    [call.guest.name, call.guest.company, call.guest.email].filter(Boolean).join(' · '),
    'Current process: ' + call.guest.topic,
    ...(manual ? ['Recorded by William on behalf of the guest.'] : []),
    ...lines,
  ];

  try {
    await sendEmail(owner, titles[kind] + ' preparation · ' + when, body.join('\n\n'));
  } catch {
    await calls.updateOne({ _id: id, preparationUntil: until }, { $unset: { preparationUntil: '' } });
    throw new BookingError(503, 'Could not send your answers. Please retry or bring them to the call.');
  }

  await calls.updateOne(
    { _id: id, preparationUntil: until },
    queueChange({ $set: { preparationSent: true }, $unset: { preparationUntil: '' } }, call, 'prepared', answers),
  );
}
