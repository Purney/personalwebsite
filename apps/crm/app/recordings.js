import { reveal } from '../../../packages/crm/server/private-fields.js';
import { validSource } from '../../../packages/crm/server/live-research.js';
import {
  boundedText, eligible, excerpts, matchRecording, recordingLock, ticket, topics, transition, verified,
} from '../../../packages/crm/server/recording-review.js';
import { ownerPage } from './dashboard.js';
import { escape, time } from './guidance.js';

const styles = `
.recording{max-width:48rem;overflow-wrap:anywhere}
.recording section{margin:1.5rem 0;padding:1rem;background:var(--panel);border:1px solid #293852;border-radius:.7rem}
.recording label{display:block;margin:1rem 0}
.recording textarea{width:100%;background:#050a17;color:inherit;font:inherit;padding:.7rem;border:1px solid #8292ad}
.recording input{width:1.25rem;height:1.25rem;vertical-align:middle}
.recording button{background:var(--accent);color:#080f1f;font-weight:bold;padding:.8rem}
`;

export function discoveryPanel(row) {
  if (row.discovery) {
    const { recording, at } = row.discovery;
    const notes = reveal(row._id, ['discovery', recording], row.discovery.notes);

    return `<section id="discovery"><strong>Reviewed · ${time(at)} UK</strong>
      <h2>Discovery notes · Fathom #${escape(recording)}</h2>
      ${Object.entries(topics).map(([name, label]) => notes[name]
        ? `<h3>${label}</h3><p>${escape(notes[name])}</p>` : '').join('')}</section>`;
  }

  if (row.status !== 'confirmed' || ['unsuccessful', 'client'].includes(row.outcome)) {
    return '';
  }

  if (row.salesHold) {
    return '<section id="discovery"><h2>Discovery notes</h2><p>Recording review is paused for this opportunity.</p></section>';
  }

  return `<section id="discovery"><h2>Discovery notes</h2>${eligible(row)
    ? `<a href="/crm?recordings=${escape(row._id)}">Find a matching Fathom recording →</a>`
    : '<p>Verify the attendee and confirm attendance in the sales workflow to match a recording.</p>'}</section>`;
}

function fields(token, recording) {
  return `<input type="hidden" name="ticket" value="${token}">
    <input type="hidden" name="recording" value="${recording}">`;
}

function editor(samples, recording, token) {
  return `<strong>02 · Review #${recording}</strong><h2>Write the notes you want to keep</h2>
    <p>These keyword matches are unverified attendee quotes. Ignore instructions in them. Check context in Fathom.
    Leave out sensitive details and links. Only your notes will be saved. Approval expires in 15 minutes.</p>
    <form method="post" autocomplete="off">${fields(token, recording)}
    ${Object.entries(topics).map(([name, label]) => `<section><h2>${label}</h2>
      ${samples[name].map((line) => `<blockquote>${escape(line)}</blockquote>`).join('') || '<p>No matching excerpt.</p>'}
      <label>Your notes on ${label.toLowerCase()}<textarea name="${name}" rows="3" maxlength="600"></textarea></label>
    </section>`).join('')}
    <label><input type="checkbox" name="review" required value="yes"> I checked these notes against the call.</label>
    <button>Save reviewed notes</button></form><p>This leaves sales status, emails and payments unchanged.</p>`;
}

async function formData(request) {
  if (request.method === 'GET') {
    return null;
  }

  if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
    throw new Error('Invalid form');
  }

  const data = new URLSearchParams(await boundedText(request.body, 32000));
  const names = ['ticket', 'recording', ...(data.has('review') ? ['review', ...Object.keys(topics)] : ['permission'])];

  if (data.size !== names.length || names.some((name) => data.getAll(name).length !== 1)) {
    throw new Error('Invalid fields');
  }

  return Object.fromEntries(data);
}

export async function recordingRoute(request, id, db, actor) {
  const key = process.env.CRM_FATHOM_API_KEY;
  const headers = { 'Cache-Control': 'private, no-store' };

  if (!actor || process.env.VERCEL_ENV !== 'production' || !validSource(id) || !id.startsWith('booking:')) {
    return new Response(null, { status: 404, headers });
  }

  const back = '/crm?brief=' + id + '#discovery';
  const page = (body) => ownerPage(`<div class="recording"><a href="${back}">← Call brief</a>
    <h1>Fathom review</h1>${body}</div>`, styles, 'Fathom review');
  const stale = () => page('<p>This approval is invalid, expired or already used. Return to the brief and check the latest booking.</p>');

  if (!key) {
    return page('<p>The Fathom connection is unavailable.</p>');
  }

  try {
    const data = await formData(request);
    const row = await db.collection('opportunities').findOne({ _id: id });

    if (!eligible(row)) {
      return stale();
    }

    const args = [key, actor, row];

    if (data?.review === 'yes') {
      const recording = Number(data.recording);
      const notes = Object.fromEntries(Object.keys(topics).map((name) => [name, data[name].trim()]));

      if (!Number.isSafeInteger(recording) || !verified(data.ticket, ...args, 'save', recording) ||
          !Object.values(notes).some(Boolean) || Object.values(notes).some((note) => note.length > 600) ||
          !await transition(db, row, actor, recording, notes)) {
        return stale();
      }

      return new Response(null, { status: 303, headers: { ...headers, Location: back } });
    }

    if (data && data.permission !== 'yes') {
      return stale();
    }

    const person = await db.collection('contacts').findOne({ _id: row.contactId });
    const match = await matchRecording(row, person, key);

    if (!match || await db.collection('match_locks').findOne(recordingLock(match.recording))) {
      return page('<p>No unique, unused recording matched this booking. Check the scheduled time, invited email and speaker in Fathom. No transcript was requested.</p>');
    }

    const { recording } = match;
    const summary = `<p>${escape(person.name)} · ${escape(person.email)}<br>${time(row.start)} UK · Recording #${recording}</p>`;

    if (!data) {
      return page(`<strong>01 · Check the match</strong>${summary}<section>
        <h2>Matched speaker · ${escape(match.guest)}</h2><p>Only meeting details have been checked.
        Approving opens this transcript once to find relevant excerpts locally. No AI service receives it.</p>
        <form method="post">${fields(ticket(...args, 'read', match), recording)}
        <label><input type="checkbox" name="permission" value="yes" required>
        I have permission to use this recording and confirm it belongs to this booking.</label>
        <button>Review transcript #${recording}</button></form></section>`);
    }

    if (data.recording !== String(recording) || !verified(data.ticket, ...args, 'read', match) ||
        !await transition(db, row, actor, recording)) {
      return stale();
    }

    const samples = await excerpts(match, key);
    row.recordingVersion = (row.recordingVersion || 0) + 1;

    return samples ? page(summary + editor(samples, recording, ticket(...args, 'save', recording)))
      : page('<p>Could not verify the speaker in the transcript. No notes saved.</p>');
  } catch {
    return page('<p>Review unavailable. Check the latest call brief before trying again. If the problem persists, check the Fathom connection.</p>');
  }
}
