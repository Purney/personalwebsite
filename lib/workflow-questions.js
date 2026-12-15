export const preparationCopy = {
  detail: {
    title: 'Let’s personalise your drawing search demo',
    summary: 'Show me how you organise drawings',
    intro: 'Even one example helps me tailor the demo to your practice and check whether I can help your team find drawings faster.',
    action: 'Personalise my demo',
    thanks: 'Thanks. I’ll use your answers to prepare a demo around the way your team works.',
  },
  audit: {
    title: 'Let’s tailor the consultation to your practice',
    summary: 'Show me where your team loses time',
    intro: 'Pick one task or rank a few. I’ll use your priorities to prepare a relevant example and check whether an audit could help your practice.',
    action: 'Personalise my consultation',
    thanks: 'Thanks. I’ll use your priorities to prepare for our consultation.',
  },
  general: {
    title: 'Let’s explore what you could automate',
    summary: 'Show me how a task gets done today',
    intro: 'Even one step helps. I’ll use your example to prepare a walkthrough and check which parts of the process could be automated.',
    action: 'Personalise my call',
    thanks: 'Thanks. I’ll use your workflow to prepare a relevant example for our call.',
  },
};

export const workflows = {
  audit: {
    heading: 'Which tasks take the most time?',
    hint: 'Drag or tap tasks to add them. Put your biggest challenge first.',
    list: 'Practice priorities',
    empty: 'Drop your top priority here',
    custom: 'Another challenge',
    placeholder: 'e.g. Checking door schedules',
    options: [
      'Finding drawings', 'Issuing drawing sets', 'Checking revisions', 'Chasing approvals',
      'Writing meeting notes', 'Project reporting', 'Timesheets and fees', 'Setting up projects',
    ],
    tools: ['Revit', 'AutoCAD', 'Archicad', 'Autodesk Docs', 'SharePoint', 'Excel', 'Outlook', 'Teams'],
    context: {
      key: 'size', label: 'How many people work at your practice?',
      choices: ['Just me', '2–9', '10–24', '25–49', '50–99', '100 or more'],
    },
    impact: {
      key: 'impact', label: 'What causes the most repeated work?',
      choices: ['Copying data between tools', 'Finding the latest version', 'Fixing errors', 'Waiting for replies', 'Manual checks'],
    },
    numbers: [
      ['hours', 'Team hours per week on the top priority', 10000],
      ['target', 'Hours you’d like to recover each week', 10000],
    ],
  },
  general: {
    heading: 'What happens first, then next?',
    hint: 'Drag or tap steps in order. Start with what triggers the work. You can repeat a step.',
    list: 'Your workflow',
    empty: 'Drop your first step here',
    custom: 'Another step',
    placeholder: 'e.g. Check stock',
    options: [
      'Email arrives', 'Form submitted', 'Scheduled task', 'Extract information', 'Check details',
      'Update spreadsheet', 'Update CRM', 'Generate document', 'Request approval', 'Send confirmation',
    ],
    tools: ['Outlook', 'Gmail', 'Excel', 'Google Sheets', 'HubSpot', 'Salesforce', 'Xero', 'Slack'],
    context: {
      key: 'industry', label: 'Which industry do you work in?',
      choices: ['Professional services', 'Architecture and construction', 'Property', 'Finance', 'Retail', 'Manufacturing', 'Technology', 'Other'],
    },
    impact: {
      key: 'impact', label: 'What happens when something goes wrong?',
      choices: ['We redo the work', 'A customer waits', 'An order or lead gets missed', 'An invoice is delayed', 'We escalate to a manager', 'Little impact'],
    },
    numbers: [
      ['frequency', 'Times the team runs this process each week', 100000],
      ['minutes', 'Staff minutes per run today', 10080],
      ['target', 'Minutes you’d like to recover per run', 10080],
    ],
  },
};

export const outcome = {
  key: 'outcome', label: 'What would a good result look like?',
  choices: ['Free up staff time', 'Fewer errors', 'Faster turnaround', 'Less overtime', 'More consistent records', 'Still exploring'],
};

export const timing = {
  key: 'timing', label: 'When would you like to make a change?',
  choices: ['As soon as possible', 'Within 3 months', 'Within 6 months', 'Later', 'Just researching'],
};

export const funding = {
  key: 'funding', label: 'How would you decide whether to go ahead?',
  choices: ['Budget approved', 'Need a business case', 'Need a partner or manager to approve', 'No budget yet', 'Prefer to discuss'],
};

export const rate = ['rate', 'Approximate staff cost per hour (£)', 10000];

export function validStep(value) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 60 && !/[\u0000-\u001f<>@]|https?:\/\//i.test(value);
}
