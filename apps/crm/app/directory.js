import { reveal } from '../../../packages/crm/server/private-fields.js';
import { bankInvoices } from '../../../packages/crm/server/bank.js';
import { bankHistory } from './reports/payments.js';
import { randomBytes } from 'node:crypto';
import { opportunitiesFor } from '../../../packages/crm/server/inbox.js';
import { addManual, reopenQuestions, schedule, slots } from '../../../packages/crm/server/manual-intake.js';
import { validId } from '../../../packages/crm/server/portal-access.js';
import { boundedText } from '../../../packages/crm/server/recording-review.js';
import { canAddProject } from '../../../packages/crm/server/live-quotes.js';
import { digest } from '../../../packages/crm/server/commercial.js';
import { offers } from '../../../packages/crm/server/research.js';
import { ownerPage, quickActions } from './dashboard.js';
import { escape, time } from './guidance.js';
import { nextStep, paymentEvidence } from './pipeline.js';
import { newProjectForm } from './quote.js';

const root = '/crm?clients=';
const actions = {
  prospect: 'Add prospect', schedule: 'Schedule call', history: 'Log previous call', client: 'Add existing client',
};
const styles = `
.directory{overflow-wrap:anywhere}
.directory .editor{max-width:43rem;margin:1.75rem auto}
.directory .controls,.directory .pair{display:grid;gap:1rem;grid-template-columns:repeat(2,minmax(0,1fr));align-items:end}
.directory .controls{grid-template-columns:2fr 1fr auto;margin:1.5rem 0}
.directory label{display:block;margin:.75rem 0;color:var(--muted)}
.directory :is(input:not([type=checkbox]):not([type=radio]),textarea,select){display:block;width:100%;padding:.65rem;background:var(--ink);color:var(--paper);border:1px solid #51617e;margin-top:.35rem}
.directory fieldset{min-width:0;border:1px solid var(--line);padding:1rem;margin:1.5rem 0}
.directory fieldset label{display:flex;gap:.65rem;align-items:baseline;cursor:pointer}
.directory fieldset input{flex:none;accent-color:var(--accent)}
.directory .controls label{margin:0}
.directory article{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr) minmax(0,1fr);gap:.9rem;padding:1.1rem 0;border-top:1px solid var(--line);align-items:center}
.directory article a{display:inline-block;padding:.45rem 0}
.directory .stage{color:var(--accent);font-weight:600}
.directory details{padding:1rem 0}
.directory summary{font-weight:600;color:var(--accent)}
.directory button{margin:0}
.directory .notes{white-space:pre-wrap}
@media(max-width:44rem){.directory .controls,.directory article,.directory .pair{grid-template-columns:minmax(0,1fr);gap:.35rem}}
`;

function page(content) {
  return ownerPage('<div class="desk directory">' + content + '</div>', styles, 'Client projects');
}

function back(id) {
  return '<a href="' + root + (id || 'all') + '">← ' + (id ? 'Contact and projects' : 'Client projects') + '</a>';
}

function redirect(destination) {
  return new Response(null, { status: 303, headers: {
    Location: root + destination, 'Cache-Control': 'private, no-store',
  } });
}

function entry(mode, person, times) {
  const booking = mode === 'schedule';
  const history = mode === 'history';
  const client = mode === 'client';
  const hint = {
    schedule: 'Choose an available 30-minute slot in UK time. Choose who completes the questions and whether to notify the guest.',
    history: 'Record a conversation that already took place. No calendar invitation or client email will be sent.',
    client: 'Save privately without sending an email or calendar invitation. Start a new project from their record. Existing terms stay unchanged. This does not record payment or grant portal access.',
    prospect: 'Save a private lead for research and follow-up. No email or invitation will be sent.',
  };

  return page(`${back(person?._id)}<section class="editor"><h1>${actions[mode]}</h1><p>${hint[mode]}</p>
    <form method="post" autocomplete="off">
    <input type="hidden" name="request" value="${randomBytes(16).toString('hex')}">
    <div class="pair"><label>Contact name<input name="name" maxlength="100" required value="${escape(person?.name || '')}"${person ? ' readonly' : ''}></label>
    <label>Work email<input name="email" type="email" maxlength="254" required value="${escape(person?.email || '')}"${person ? ' readonly' : ''}></label></div>
    <label>Company (optional)<input name="company" maxlength="120" value="${escape(person?.suppliedCompany || '')}"${person ? ' readonly' : ''}></label>
    ${client ? '<input type="hidden" name="kind" value="general">' :
      '<label>Service<select name="kind">' + ['general', 'detail', 'audit'].map((id) =>
        '<option value="' + id + '">' + escape(offers[id]) + '</option>').join('') + '</select></label>'}
    ${history ? '<label>Call date and time (UK)<input name="start" type="datetime-local" required></label>' : ''}
    ${booking ? `<label>Available times (UK)<select name="start" required><option value="">Choose a time</option>
      ${times.map((slot) => '<option value="' + slot + '">' + time(slot) + '</option>').join('')}</select></label>
      <label>Meeting topic (visible if invited)<input name="topic" maxlength="500" required></label>
      <fieldset><legend>Pre-qualification and guest emails</legend>
        <strong>No guest emails</strong>
        <p>Save a private Google Meet event on your calendar. Share the meeting details yourself. Your private brief stays enabled.</p>
        <label><input type="radio" name="delivery" value="owner-quiet" required> I’ll enter the answers myself</label>
        <label><input type="radio" name="delivery" value="skip-quiet"> Skip the questions</label>
        <strong>Send an invitation and reminders</strong>
        <label><input type="radio" name="delivery" value="client"> Include a link for the guest to answer</label>
        <label><input type="radio" name="delivery" value="owner"> I’ll enter the answers myself</label>
        <label><input type="radio" name="delivery" value="skip"> Skip the questions</label>
      </fieldset>
      <label><input type="checkbox" name="confirm" value="yes" required> I’ve checked the guest, time and email choice.</label>` :
      '<label>Private notes (optional)<textarea name="note" rows="4" maxlength="2000"></textarea></label>'}
    ${history ? '<label><input name="attended" value="yes" type="checkbox" required> I confirm this call took place.</label>' : ''}
    <button>${booking ? 'Book call' : client ? 'Save without emailing' : actions[mode]}</button></form></section>`);
}

function rowView(row, report, detail) {
  const next = nextStep(row, report);
  const project = row.projectName || offers[row.kind];
  const latest = row.quote?.versions?.at(-1);
  const price = latest ? '£' + (latest.terms.setup / 100).toFixed(2) + ' setup · ' +
    (latest.terms.plans && !latest.terms.plan ? latest.terms.plans.length + ' options' :
      '£' + (latest.terms.monthly / 100).toFixed(2) + '/month') : '';
  const client = row.manual === 'client';
  const contact = row.company || row.name;

  return `<article><div>${detail ? '' : `<a href="${root}${row.contactId}"><b>${escape(contact)}</b></a>`}
    ${client ? '' : '<span>' + escape(project) + '</span>'}
    ${row.start ? '<span>' + time(row.start) + ' UK</span>' : ''}
    ${detail && row.note ? '<p class="notes">' + escape(reveal(row._id, ['manual'], row.note)) + '</p>' : ''}</div>
    <div><span class="stage">${escape(next.label)}</span><span>${price}</span></div>
    <div><a href="${escape(next.href)}">${escape(next.action)} →</a>
    ${detail && !client ? `<span><a href="/crm?brief=${row._id}">Brief</a>
      ${row._id.startsWith('booking:') ? ' · <a href="/crm?quote=' + row._id + '">Quote and billing</a>' : ''}
      ${row.project?.hash ? ' · <a href="/crm?project=' + row._id + '">Project</a>' : ''}</span>` : ''}</div></article>`;
}

function paymentHistory(rows, report, bank, id, method) {
  const agreements = new Map(rows.filter((row) => row.quote?.signature && row.quote.id)
    .map((row) => [digest(row.quote.id), row]));

  const transfers = id ? `<p>Preferred method · ${escape(method || 'Ask')}</p>
    <a href="/crm?report=payments-${id}">Manage payments and record BACS</a>${bankHistory(bank)}` : '';

  if (!agreements.size && !id) {
    return '';
  }

  const payments = (report?.rows || []).filter((item) => item.method !== 'BACS' && agreements.has(item.agreement))
    .sort((a, b) => b.received - a.received);
  const history = payments.map((item) => {
    const row = agreements.get(item.agreement);
    return `<article><a href="/crm?quote=${row._id}#billing">${escape(row.projectName || offers[row.kind])}</a>
      <div>${escape(item.stage)} · £${(item.amount / 100).toFixed(2)}
      <span>${time(item.received)} UK</span></div>
      <div>${escape(item.state)}${item.refunded ? ' · £' + (item.refunded / 100).toFixed(2) + ' refunded' : ''}</div></article>`;
  });

  const empty = report ? 'No matched Stripe invoices yet.' : 'Payment verification unavailable. Check Stripe.';
  return '<section><h2>Payment history</h2>' + transfers + (history.join('') || ([...agreements.values()].some((row) => row.quote.terms?.method !== 'BACS') ? empty : '')) + '</section>';
}

async function profile(db, id) {
  const person = await db.collection('contacts').findOne({ _id: id });
  const rows = await db.collection('opportunities').find({ contactId: id }).sort({ updatedAt: -1 }).toArray();

  if (!person || !rows.length) {
    return null;
  }

  const report = await paymentEvidence(db, rows);
  const source = rows.find(canAddProject);
  const client = rows.find((item) => item.manual === 'client');
  const customer = rows.some((item) => item.outcome === 'client');
  const bank = customer ? await bankInvoices(db, id) : [];
  const preference = customer && await db.collection('preferences').findOne({ _id: 'pay-method:' + id });
  const calls = rows.filter((item) => item.start).sort((a, b) => b.start - a.start);
  const work = rows.filter((item) => item !== client && (!item.start || item.quote || item.project));
  const show = (row) => rowView(row, report, true);

  return page(`${back()}<h1>${escape(person.suppliedCompany || person.name)}</h1>
    <p>${escape(person.name)} · ${escape(person.email)}</p>
    ${client?.note ? '<p class="notes">' + escape(reveal(client._id, ['manual'], client.note)) + '</p>' : ''}
    <nav aria-label="Contact actions"><a href="${root}schedule-${id}">Schedule call</a>
    <a href="${root}history-${id}">Log previous call</a>
    ${!rows.some((row) => row.outcome === 'client') ? '<a href="' + root + 'client-' + id + '">Add existing client</a>' : ''}</nav>
    <section><h2>Projects and quotes</h2>
    ${source ? await newProjectForm(source, db) : '<p>Confirm a call took place or add an existing client before starting a project. Resolve any contact holds first.</p>'}
    ${work.map(show).join('') || '<p>No separate projects or quotes yet.</p>'}</section>
    ${paymentHistory(rows, report, bank, customer && id, preference?.method)}
    <section><h2>Call history</h2>${calls.map(show).join('') || '<p>No calls recorded.</p>'}</section>`);
}

async function list(db, fields) {
  const rows = await opportunitiesFor(db, true);
  const report = await paymentEvidence(db, rows);
  const search = fields.get('search')?.trim().slice(0, 150) || '';
  const stage = fields.get('stage') || '';
  const stages = [...new Set(rows.map((row) => nextStep(row, report).label))].sort();
  const matches = rows.filter((row) => (!stage || stage === nextStep(row, report).label) &&
    [row.name, row.company, row.email, row.projectName, offers[row.kind]].some((value) =>
      value?.toLowerCase().includes(search.toLowerCase())));

  return page(`<h1>Client projects</h1>${quickActions()}
    <section><form class="controls" method="post">
      <label>Search contacts, companies or projects<input name="search" type="search" maxlength="150" value="${escape(search)}"></label>
      <label>Stage<select name="stage"><option value="">All stages</option>
      ${stages.map((label) => '<option' + (label === stage ? ' selected' : '') + '>' + escape(label) + '</option>').join('')}</select></label>
      <button>Filter</button></form>
      <p>${matches.length} of ${rows.length} records · UK time ${search || stage ? '<a href="/crm?clients=all">Clear filters</a>' : ''}</p>
      ${matches.map((row) => rowView(row, report, false)).join('') ||
        (rows.length ? '<p>No matching records.</p>' : '<h2>No clients or prospects yet</h2><p>Add an existing client to start a project, or add a prospect to track a new opportunity.</p>')}
    </section>`);
}

function questionnaire(token) {
  if (!/^[a-f0-9]{32}\.\d+\.\d{13}\.[a-f0-9]{64}$/.test(token)) {
    return '<p>Check the call brief for the latest questionnaire status.</p>';
  }

  return '<a href="/manage#owner-questions=' + token + '">Enter pre-qualification answers →</a>';
}

export async function clientDirectory(request, target, db, actor) {
  const missing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
  const post = request.method === 'POST';

  if (!actor || (post && request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded')) {
    return missing();
  }

  const fields = post ? new URLSearchParams(await boundedText(request.body, 32000)) : new URLSearchParams();

  if (target === 'all') {
    return list(db, fields);
  }

  if (validId(target) && !post) {
    return await profile(db, target) || missing();
  }

  const questions = /^questions-([a-f0-9]{32})$/.exec(target);

  if (post && questions) {
    const token = await reopenQuestions(db, questions[1]).catch(() => null);

    return page('<a href="/crm?brief=booking:' + questions[1] + '">← Call brief</a><h1>Pre-qualification</h1>' +
      questionnaire(token));
  }

  const match = /^(prospect|client|schedule|history)(?:-([a-f0-9]{32}))?$/.exec(target);

  if (!match) {
    return missing();
  }

  const [, mode, id] = match;
  const person = id && await db.collection('contacts').findOne({ _id: id });

  if (id && !person) {
    return missing();
  }

  if (!post) {
    const times = mode === 'schedule' ? await slots().catch(() => null) : [];

    if (mode === 'schedule' && !times?.length) {
      return page(back(id) + '<h1>Schedule call</h1><p>' +
        (times ? 'No free times in the booking window.' : 'Calendar unavailable. Try again shortly.') + '</p>');
    }

    return entry(mode, person, times);
  }

  if (person && (person.name !== fields.get('name') || person.email !== fields.get('email') ||
      (person.suppliedCompany || '') !== fields.get('company'))) {
    return missing();
  }

  try {
    if (mode === 'schedule') {
      const result = await schedule(db, actor, fields);
      const notice = result.quiet ? 'No guest emails or invitations. Share the meeting details yourself.' :
        result.questions === 'client' ? 'The invitation includes a link to the questionnaire.' : 'Guest invitation and reminders enabled.';

      return page(back(id) + (result.confirmed
        ? '<h1>Call booked</h1><p>' + notice + '</p>' +
          (result.questions === 'owner' ? questionnaire(result.preparationToken) : '')
        : '<h1>Booking pending</h1><p>Check your calendar before trying again.</p>'));
    }

    return redirect(await addManual(db, actor, mode, fields));
  } catch {
    const message = mode === 'schedule'
      ? 'Check your calendar before retrying. Confirm availability, guest details and permission to contact them.'
      : 'Check the details and search for an existing contact with the same email or company. For a previous call, use a past UK time outside the clock change.';

    return page(back(id) + '<h1>Could not confirm this entry</h1><p>' + message +
      '</p><a href="' + root + target + '">Review entry</a>');
  }
}
