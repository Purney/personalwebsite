export const drawingFields = [
  'Drawing name',
  'Drawing description',
  'Drawing number',
  'Client name',
  'Project name',
  'Project number',
  'Revision',
];

export const codesOnly = 'Nowhere – just codes';
export const fieldSources = ['Issue sheet', 'Drawing title block', 'Drawing register', 'Notes on the sheet', 'Folder name', 'File name', 'Other'];
export const maxParts = 10;

export function validLabel(value) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 40 && !/[\u0000-\u001f<>@:\\/]/.test(value);
}

export const descriptionSources = [...fieldSources, 'Drawing title or description', codesOnly];

export const questions = [
  {
    key: 'storage',
    label: 'Where are most of your drawings stored?',
    choices: ['Shared drive or server', 'SharePoint or OneDrive', 'Autodesk Docs', 'Local computers', 'Other or mixed'],
  },
  {
    key: 'format',
    label: 'What type of file do you usually open?',
    choices: ['PDF with selectable text', 'Scanned PDF or image', 'Native CAD or BIM file', 'A mixture', 'Unsure'],
  },
  {
    key: 'consistency',
    label: 'How often does the same naming pattern apply?',
    choices: ['Almost always', 'Only on newer jobs', 'It varies by project', 'No standard pattern', 'Unsure'],
  },
  {
    key: 'impact',
    label: 'What usually happens when a detail is hard to find?',
    choices: ['We redraw it', 'We interrupt a colleague', 'An issue deadline slips', 'We risk using an old revision', 'Little impact', 'Other'],
  },
  {
    key: 'benefit',
    label: 'What would make a pilot worthwhile?',
    choices: ['More time for billable work', 'Less overtime', 'Fewer redraws', 'Fewer errors', 'Faster onboarding', 'Still exploring'],
  },
  {
    key: 'budget',
    label: 'Have you set aside a budget for a pilot?',
    choices: ['No budget yet', 'Depends on the business case', 'Under £1,000', '£1,000–£2,999', '£3,000–£4,999', '£5,000 or more', 'Prefer to discuss'],
  },
];

export const estimates = [
  { key: 'searches', label: 'Searches per week across the team', max: 1000 },
  { key: 'minutes', label: 'Minutes to find and check one detail today', max: 480 },
  { key: 'target', label: 'Target minutes for the same task', max: 480 },
  { key: 'rate', label: 'Approximate staff cost per hour (£)', max: 10000 },
];
