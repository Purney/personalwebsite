import { calls, calendar, changeMeeting, selectedCall } from '../../preview/meetings.js';
import { savedReview } from '../../preview/meeting-results.js';
import { analyse, dryRun } from '../../../../packages/crm/server/fathom.js';
import { escape } from './view.js';
import { engagementView } from '../projects/workspace.js';

const currency = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: 0 });
const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London' });

function work(notes, button) {
  const { requirements, tasks, missing, quote } = notes;
  const group = (title, items) => items.length
    ? `<h3>${title}</h3><ul>${items.map((text) => `<li>${escape(text)}</li>`).join('')}</ul>` : '';

  return `<section><strong>Approved notes · internal only</strong>
    ${group('Requirements', requirements)}${group('Inputs to request', missing)}
    ${tasks.length ? '<h3>Tasks for William</h3><ol>' + tasks.map((task, index) =>
      `<li>${escape(task.label)}<small>${task.doneAt ? 'Completed · ' + date.format(task.doneAt)
        : button('finish-' + index, 'Complete task ' + (index + 1))}</small></li>`).join('') + '</ol>' : ''}
    ${quote ? `<article><h3>Quote draft · ${escape(quote.name)}</h3>
    <p>${escape(quote.scope.join('. '))}</p>
    <b>${currency.format(quote.setup / 100)} setup · ${currency.format(quote.monthly / 100)} monthly</b>
    <p>50% deposit, balance before handover. Monthly service begins at handover.</p>
    <small>${escape(quote.warning)} Check scope and terms before issue. Nothing sent.</small></article>`
    : '<p>No new quote drafted.</p>'}</section>`;
}

export function meetingView(board, id, local = false) {
  const call = calls.find((item) => item.id === id);

  if (!call) {
    return null;
  }

  const records = board.meetings ?? [];
  const row = records.find((item) => item.id === id);
  const plan = dryRun(records, calls, calendar);
  const count = (status) => plan.filter((item) => item.status === status).length;
  const link = local ? '/pipeline/' : '/crm?meeting=';
  const button = (action, title) => local && changeMeeting(structuredClone(board), id, action)
    ? `<button name="action" value="${action}">${title}</button>` : '';
  const cards = calls.map((item, i) => {
    const entry = records.find((record) => record.id === item.id);
    const state = entry?.approved ? 'Approved' : entry?.lead ? 'Linked' : entry ? 'On hold' : plan[i].status;

    return `<a href="${link + item.id}" ${id === item.id ? 'aria-current="page"' : ''}>
      <b>${escape(item.guest)}</b><span>${item.type} · ${state}</span></a>`;
  });
  const { outcome } = analyse(selectedCall(call, row));
  const review = savedReview(call);
  const lead = board.leads.find((item) => item.id === row?.lead);
  const pipeline = local ? '/pipeline/' : '/crm?pipeline=';
  const decision = button('confirmOutcome', outcome === 'Follow-up' ? 'Confirm follow-up in 2 days' : 'Confirm ' + outcome.toLowerCase());
  const proof = call.lines.map((line, index) => {
    const fact = analyse({ ...call, lines: [line] }).evidence[0];
    const label = review?.facts.find((item) => item.line === index)?.label || fact?.kind || 'Check manually';
    const excluded = row?.excluded?.includes(index);
    const toggle = button('toggle-' + index, (excluded ? 'Restore ' : 'Exclude ') + line.time);

    return `<li><strong>${excluded ? 'Excluded · ' : ''}${escape(label)}</strong>
      <small>${escape(line.time)} · ${escape(line.speaker)}</small>“${escape(line.text)}”
      ${toggle ? '<div>' + toggle + '</div>' : ''}</li>`;
  });
  const status = row?.lead ? 'Matched by reference, time and attendee' : row ? 'On hold · missing reference' : 'Dry run';
  const history = calls.filter((other) => row?.lead && other.start < call.start &&
    records.some((record) => record.id === other.id && record.lead === row.lead && record.approved))
    .sort((a, b) => b.start - a.start).map((other) => {
      const notes = records.find((item) => item.id === other.id).approved;
      const summary = [...notes.requirements, ...notes.tasks.filter((item) => !item.doneAt).map((item) => item.label)];

      return `<li><a href="${link + other.id}">${other.type} · ${date.format(other.start)}</a>
        <small>${escape(summary.join(' · ') || 'No open tasks or requirements')}</small></li>`;
    });

  const body = `<div class="panels"><div><section>
    <strong>${status}</strong><h2>${escape(call.guest)} · ${call.type}</h2>
    <p>${date.format(call.start)} UK time · ${call.id}</p>
    ${row?.lead ? `<article><strong>Suggested outcome</strong><h3>${outcome}</h3>
      ${row.confirmed ? 'Confirmed · ' + row.confirmed : 'Review the evidence before updating the pipeline.'}</article>`
    : '<p>Unlinked. No notes or pipeline actions can be approved.</p>'}
    <h3>Call evidence</h3><small>${review ? 'Saved OpenAI analysis' : 'Local rules'} · Check each excerpt before approving notes.</small>
    <ol>${proof.join('')}</ol>
    </section>${row?.approved ? work(row.approved, button) : ''}
    ${row?.message ? `<section><h2>Follow-up draft</h2><p class="letter">${escape(row.message)}</p>
      ${row.messageApproval ? '<strong>Approved for rehearsal · never sent</strong>'
        : button('approveMessage', 'Approve message only') || '<small>Check attendance and opportunity status before approval.</small>'}
      <small>Delivery disabled</small></section>` : ''}</div>
    <aside><section><h2>Review</h2>
    ${lead ? `<a href="${pipeline + lead.id}">${escape(lead.company)} · ${lead.stage} →</a>` : ''}
    ${local && lead?.attendance === 'unknown' ? '<p>Open the opportunity above and confirm attendance before applying an outcome.</p>' : ''}
    ${row?.approved ? `<p>Notes approved · ${date.format(row.approvedAt)}</p>` : ''}
    ${row?.reviewed ? '<p>Reviewed and left unlinked.</p>' : ''}
    ${button('hold', 'Keep unlinked') + button('approveNotes', 'Approve notes')}
    ${row?.approved && !row.confirmed && local ? decision || '<p>No outcome action available. Check attendance and the current stage for discovery calls.</p>' : ''}
    <small>Approving notes creates internal work only. It cannot change a sale or send a quote.</small></section>
    ${history.length ? '<section><h2>Earlier approved calls</h2><ol>' + history.join('') + '</ol></section>' : ''}
    <section><h2>Fictional import</h2><p>${records.length} of ${calls.length} imported</p>
    <p>Next run · ${count('Matched')} matches, ${count('Review')} for review, ${count('Duplicate')} duplicates skipped</p>
    ${button('import', 'Import fictional calls')}
    ${board.lastBatch ? `<p>${escape(board.lastBatch)}</p>${button('reverse', 'Reverse latest batch')}` : ''}
    <small>Reversing preserves reviewed calls and pipeline edits.</small></section></aside></div>`;

  return `<div class="pipeline"><a href="${pipeline}demo-detail">← Sales pipeline</a>
    <h1>Meeting review</h1><p>Fictional Fathom excerpts · ${local ? 'Local rehearsal' : 'Read only'} · Sync and email off</p>
    <nav aria-label="Meetings">${cards.join('')}</nav>
    ${local ? `<form method="post" action="/pipeline/${id}"><input type="hidden" name="revision" value="${board.revision}">${body}</form>` : body}
    </div>${local ? engagementView(board, id) : ''}`;
}
