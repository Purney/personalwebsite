export const day = 86400000;
export const stages = {
  enquiry: 'Enquiry',
  booked: 'Booked', attended: 'Attended', qualified: 'Qualified', proposed: 'Proposed',
  won: 'Won', lost: 'Lost', dormant: 'Dormant',
};

const nextStages = {
  enquiry: ['qualified'],
  booked: [], attended: ['qualified'], qualified: ['proposed'], proposed: ['won'],
  dormant: [], won: [], lost: [],
};
const cadence = [2, 7, 14, 60];

function record(lead, now, label, task) {
  lead.history.push({ at: now, label, task: task?.id ?? null, due: task?.due ?? null });
}

function schedule(lead, now, label, due, kind = 'review') {
  const task = { id: lead.tasks.length + 1, label, kind, due, state: 'scheduled' };
  lead.tasks.push(task);
  record(lead, now, 'Scheduled · ' + label, task);
  return task;
}

export function pending(lead) {
  return lead.tasks.filter((task) => ['scheduled', 'snoozed'].includes(task.state))
    .sort((a, b) => a.due - b.due || a.id - b.id);
}

function finish(lead, task, now, state) {
  task.state = state;
  record(lead, now, (state === 'completed' ? 'Completed' : 'Cancelled') + ' · ' + task.label, task);
}

function withdraw(lead, now, preserveAttendance = false) {
  for (const task of pending(lead)) {
    if (preserveAttendance && task.kind === 'attendance') {
      continue;
    }

    finish(lead, task, now, 'cancelled');
  }

  if (lead.draft) {
    record(lead, now, 'Withdrawn · draft ' + lead.draft.id);
    lead.draft = null;
  }
}

function draft(lead, now, rebook) {
  const first = lead.attendee.split(' ')[0];
  const id = ++lead.draftCount;
  const subject = {
    'demo-detail': 'finding technical drawings',
    'demo-audit': 'your practice’s automation priorities',
    'demo-general': 'reducing repeated data entry',
  }[lead.id] ?? { detail: 'finding technical drawings', audit: 'your practice’s automation priorities',
    general: 'reducing repeated data entry' }[lead.kind] ?? 'your project';
  const copy = rebook
    ? 'We missed each other for our call about ' + subject + '. Would you like to arrange another slot? If you reply with a couple of times that suit you, I’ll work around your diary.'
    : 'Is ' + subject + ' still a priority for your team? I’m happy to pick up where we left off or leave things here for now.';

  lead.draft = {
    id, approved: false,
    subject: rebook ? 'Finding another time for our call' : 'Checking in on next steps',
    body: 'Hi ' + first + ',\n\n' + copy + '\n\nBest wishes,\nWilliam',
  };
  record(lead, now, 'Prepared · draft ' + id);
}

export function booked(example, start, now) {
  const lead = {
    id: example.id, attendee: example.lead.attendee, company: example.lead.name,
    owner: 'William Purnell', stage: 'booked', start, attendance: 'unknown', approvals: [],
    tasks: [], history: [], draft: null, draftCount: 0, optedOut: false,
    messageIds: [], thread: null, lastActivity: now, issue: null, held: null,
  };

  record(lead, now, 'Discovery call booked');
  schedule(lead, now, 'Confirm attendance', start + 30 * 60000, 'attendance');

  return lead;
}

export function initialiseSales(row, now) {
  const lead = booked({ id: row._id, lead: { attendee: '', name: '' } }, Number(row.start), now);
  lead.kind = row.kind;

  if (row.status === 'enquiry') {
    lead.stage = 'enquiry';
    lead.attendance = 'none';
    lead.tasks = [];
    lead.history = [];
    record(lead, now, 'Enquiry received');
    schedule(lead, now, 'Review enquiry', now);
  }

  return lead;
}

export function pauseSales(lead, now, label, preserveAttendance = false) {
  withdraw(lead, now, preserveAttendance);
  record(lead, now, label);
}

export function moveSales(lead, start, now) {
  pauseSales(lead, now, 'Appointment changed');
  lead.start = start;
  lead.attendance = 'unknown';
  lead.stage = 'booked';

  if (!lead.optedOut) {
    schedule(lead, now, 'Confirm attendance', start + 30 * 60000, 'attendance');
  }
}

export function manualReply(lead, now) {
  pauseSales(lead, now, 'Reply recorded by owner', true);
  lead.lastActivity = now;
  schedule(lead, now, 'Review reply', now, 'reply');
}

function closed(lead) {
  return ['lost', 'won'].includes(lead.stage);
}

// The synthetic mailbox supplies verified identifiers only. Never store the message body.
export function linkReply(lead, message, now) {
  if (!message || typeof message.id !== 'string' || !/^demo-msg-[a-z0-9-]{1,60}$/.test(message.id) ||
      lead.messageIds.includes(message.id)) {
    return false;
  }

  const accepted = message.approved === true && message.verified === true &&
    message.mailbox === 'hello@william-purnell.com' && Array.isArray(message.contacts) && message.contacts.length === 1 &&
    message.contacts[0] === lead.id && message.thread === 'demo-thread-' + lead.id;

  if (lead.held || lead.optedOut || closed(lead)) {
    return false;
  }

  withdraw(lead, now, true);

  if (!accepted) {
    lead.issue = 'Check the recipient before linking this reply';
    lead.held = message.id;
    record(lead, now, 'Reply held for identity review');
    return false;
  }

  lead.messageIds.push(message.id);
  lead.thread = message.thread;
  lead.lastActivity = now;
  lead.issue = null;
  record(lead, now, 'Verified reply linked');

  schedule(lead, now, 'Review reply', now, 'reply');

  return true;
}

export function actions(lead, now) {
  const options = {};
  const task = pending(lead)[0];
  const live = !closed(lead) && !lead.optedOut;

  if (!lead.optedOut) {
    options.optout = 'Record opt-out';
  }

  if (!live) {
    return options;
  }

  if (lead.issue) {
    options.resolve = lead.held ? 'Dismiss unrelated message' : 'Acknowledge failure';
    return options;
  }

  if (lead.stage === 'booked' && lead.attendance === 'unknown' && now >= lead.start + 30 * 60000) {
    options.attended = 'Confirm attendance';
    options.missed = 'Confirm no-show';
  }

  for (const stage of nextStages[lead.stage]) {
    options[stage] = 'Mark ' + stages[stage].toLowerCase();
  }

  if (lead.stage !== 'dormant') {
    options.dormant = 'Move to dormant';
  }

  options.lost = 'Mark lost';
  options.rebook = lead.start > now ? 'Reschedule call' : 'Book another call';
  options.remind = 'Add reminder in 2 days';
  options.week = 'Add reminder in 7 days';

  if (task && task.kind !== 'attendance') {
    options.snooze = 'Snooze one day';
    options.complete = 'Complete reminder';
    options.cancel = 'Cancel reminder';

    if (task.due <= now && task.kind === 'review' && !lead.draft && lead.attendance !== 'unknown') {
      options.follow = 'Draft follow-up';
    }
  }

  if (lead.draft) {
    if (!lead.draft.approved) {
      options.approve = 'Approve draft only';
    } else {
      options.archive = 'Archive approved draft';
    }

    options.discard = 'Discard draft';
  }

  return options;
}

export function applyAction(lead, action, now) {
  const allowed = actions(lead, now);

  if (typeof action !== 'string' || !Object.hasOwn(allowed, action)) {
    throw new Error('Action unavailable');
  }

  const task = pending(lead)[0];

  if (action === 'remind' || action === 'week') {
    schedule(lead, now, 'Review next steps', now + (action === 'week' ? 7 : 2) * day);
  } else if (action === 'snooze') {
    task.due = Math.max(now, task.due) + day;
    task.state = 'snoozed';
    record(lead, now, 'Snoozed · ' + task.label, task);
  } else if (action === 'complete' || action === 'cancel') {
    finish(lead, task, now, action === 'complete' ? 'completed' : 'cancelled');
  } else if (action === 'approve' || action === 'discard' || action === 'archive') {
    const approved = action === 'approve';
    const decision = { approve: 'Approved', discard: 'Discarded', archive: 'Archived' };

    if (approved) {
      const { id, subject, body } = lead.draft;
      lead.approvals.push({ id, subject, body, at: now, owner: lead.owner });
    }

    record(lead, now, decision[action] + ' · draft ' + lead.draft.id);
    lead.draft = approved ? { ...lead.draft, approved: true } : null;
  } else if (action === 'follow') {
    finish(lead, task, now, 'completed');

    // One decision covers the current review. Do not stack drafts for overdue checkpoints.
    for (const overdue of pending(lead)) {
      if (overdue.kind === 'review' && overdue.due <= now) {
        finish(lead, overdue, now, 'cancelled');
      }
    }

    draft(lead, now, lead.attendance === 'missed');
  } else if (action === 'resolve') {
    if (lead.held) {
      lead.messageIds.push(lead.held);
      lead.held = null;
    }

    lead.issue = null;
    record(lead, now, allowed.resolve);
  } else {
    if (action === 'attended' || action === 'missed') {
      const check = pending(lead).find((entry) => entry.kind === 'attendance');

      if (check) {
        finish(lead, check, now, 'completed');
      }
    }

    withdraw(lead, now);
    record(lead, now, allowed[action]);

    if (action === 'optout') {
      lead.optedOut = true;
      lead.issue = null;
      lead.held = null;
      lead.lastActivity = now;
    } else if (action === 'rebook') {
      lead.stage = 'booked';
      lead.attendance = 'unknown';
      lead.start = Math.max(now, lead.start) + day;
      lead.lastActivity = now;
      schedule(lead, now, 'Confirm attendance', lead.start + 30 * 60000, 'attendance');
    } else if (action === 'missed' || action === 'proposed') {
      if (action === 'missed') {
        lead.attendance = 'missed';
        draft(lead, now, true);
      } else {
        lead.stage = 'proposed';
      }

      for (const delay of cadence) {
        const label = delay === 60 ? 'Dormant review' : 'Follow-up review';
        schedule(lead, now, label + ' · day ' + delay, now + delay * day);
      }
    } else {
      lead.stage = action;

      if (action === 'attended') {
        lead.attendance = 'attended';
        lead.lastActivity = Math.max(lead.lastActivity, lead.start);
        schedule(lead, now, 'Assess fit', now);
      } else if (action === 'qualified') {
        schedule(lead, now, 'Prepare proposal', now);
      } else if (action === 'dormant') {
        schedule(lead, now, 'Review reactivation', now + 60 * day);
      }
    }
  }
}

export function alertFailure(lead, now) {
  if (!lead.issue && !closed(lead) && !lead.optedOut) {
    withdraw(lead, now, true);
    lead.issue = 'Review failed correspondence';
    record(lead, now, 'Simulated delivery failure');
  }
}

export function inbox(lead, now) {
  const alerts = [];

  if (lead.issue) {
    alerts.push(lead.issue);
  }

  if (lead.draft && !lead.draft.approved) {
    alerts.push('Review draft ' + lead.draft.id);
  }

  for (const task of pending(lead)) {
    if (task.due <= now) {
      alerts.push((task.due < now ? 'Overdue · ' : 'Due · ') + task.label);
    }
  }

  return alerts;
}
