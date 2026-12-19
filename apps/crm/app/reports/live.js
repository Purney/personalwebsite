import { ownerPage } from '../dashboard.js';
import { economics } from '../../../../packages/crm/server/economics.js';
import { escape } from '../guidance.js';
import { offers } from '../../../../packages/crm/server/research.js';
import { validSource } from '../../../../packages/crm/server/live-research.js';
import { allowance } from '../../../../packages/crm/server/live-project.js';
import { liveApi, liveConfigured, liveReport } from '../../../../packages/crm/server/stripe-live.js';

const currency = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
const month = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', month: 'short', year: 'numeric' });

function money(pence) {
  return currency.format(pence / 100);
}

async function payments(report, db) {
  if (!liveConfigured()) {
    return '<h2>Live Stripe payments</h2><p>Live Stripe reconciliation is off. Verified revenue and paid conversion are unavailable.</p>';
  }

  const connected = await liveApi(process.env).then(() => true, () => false);
  if (!report) {
    return '<h2>Payment evidence unavailable</h2><p>Retry before relying on any cash totals.</p>';
  }

  const { matchedPence, rows, unmatchedReversals } = report;
  const review = rows.filter((item) => !['Matched', 'Void', 'Pending'].includes(item.state));
  const sources = await db.collection('preferences').find({ _id: /^live-binding:/ },
    { projection: { source: 1, agreement: 1 } }).toArray();
  const links = new Map(sources.map((entry) => [entry.agreement, entry.source]));

  return `<h2>Live Stripe payments</h2>
    <p>${connected ? 'William Purnell Ltd account verified.' : 'Stripe account check failed. Drafts are blocked. Figures may be out of date.'}</p>
    <p>${money(matchedPence)} matched across linked invoices.
    This excludes refunds, disputes and payments awaiting review.</p>
    <p>${review.length} to review · ${unmatchedReversals} reversals without a matching payment</p>
    ${review.map((item) => {
      const id = links.get(item.agreement);
      const label = escape(item.state) + ' · ' + escape(item.stage || 'Check in Stripe') + ' · ' + money(item.amount);
      return validSource(id) ? `<p><a href="/crm?quote=${id}">${label}</a></p>` : `<p>${label}</p>`;
    }).join('')}`;
}

export async function businessReport(db, now = Date.now()) {
  const report = liveConfigured() ? await liveReport(db).catch(() => null) : null;
  let workspace = 'Google support and folder sync is off.';

  if (process.env.VERCEL_ENV === 'production' && process.env.CRM_WORKSPACE_SYNC === 'true') {
    const prefs = db.collection('preferences');
    const [mail, drive, held] = await Promise.all([
      prefs.findOne({ _id: 'workspace-gmail' }), prefs.findOne({ _id: 'workspace-drive' }),
      prefs.countDocuments({ _id: /^workspace-email:/, review: true }),
    ]);
    const status = (record) => record?.checked && now - Number(record.checked) < 900000 ? 'recently checked' : 'check connection';
    workspace = 'Gmail · ' + status(mail) + '. Drive · ' + status(drive) +
      '. Emails left for manual matching since activation · ' + held + '. Check CRM Support in Gmail.';
  }

  const cohorts = new Map();
  let outstanding = 0;
  let recurringCash = 0;
  let committed = 0;
  let unplanned = 0;
  let openTickets = 0;
  let late = 0;
  let unanswered = 0;
  let responseHours = 0;
  let responded = 0;
  const projects = [];
  const queue = [];
  let recurring = 0;
  let ended = 0;
  let costs = 0;
  let minutes = 0;
  let enquiries = 0;
  const records = db.collection('opportunities').find({}, { projection: {
    createdAt: 1, kind: 1, status: 1, 'sales.history.label': 1, 'project.terms.customer': 1,
    'project.terms.monthly': 1, 'project.costs.amount': 1, 'project.deployment.health': 1,
    'project.inputs.status': 1, 'project.inputs.due': 1, 'project.tickets.status': 1, 'project.tickets.due': 1,
    'project.usage.from': 1, 'project.usage.included': 1, 'project.handover.at': 1, 'project.end': 1,
    'project.tickets.tag': 1, 'project.tickets.replies.at': 1, 'project.usage.status': 1,
    'project.tickets.at': 1, 'quote.id': 1, 'quote.signature.hash': 1, 'project.plan.hours': 1,
    'project.costs.kind': 1, 'project.costs.minutes': 1, 'project.tasks.blocking': 1, 'project.tasks.done': 1,
    'project.tasks.due': 1,
    'project.reviewDue': 1, 'project.review.at': 1, 'project.exit.at': 1, 'project.revokeDue': 1,
    'project.revocation.at': 1, 'project.ready.target': 1, 'project.finalAccepted.at': 1,
  } }).sort({ createdAt: -1 });

  for await (const row of records) {
    if (!validSource(row._id) || !row._id.startsWith('booking:')) {
      enquiries++;
      continue;
    }

    const key = month.format(row.createdAt) + ' · ' + offers[row.kind];
    const group = cohorts.get(key) || { booked: 0, attended: 0, qualified: 0, proposed: 0, won: 0, paid: 0 };
    const stats = economics(row, report);
    group.paid += Number(stats.paid);
    const history = new Set(row.sales?.history?.map((entry) => entry.label));
    group.booked++;

    for (const step of ['attended', 'qualified', 'proposed', 'won']) {
      if (history.has(step === 'attended' ? 'Confirm attendance' : 'Mark ' + step)) {
        group[step]++;
      }
    }

    cohorts.set(key, group);
    const p = row.project;

    if (!p) {
      continue;
    }

    const flags = [];
    outstanding += stats.pending;
    recurringCash += stats.recurring;

    if (!p.finalAccepted && p.ready) {
      if (stats.remaining === null) {
        unplanned++;
      } else {
        committed += stats.remaining;
      }
    }

    if (stats.review) {
      flags.push('Review payment evidence');
    }

    if (stats.margin !== null && stats.margin < 0) {
      flags.push('Recorded costs exceed receipts');
    }

    if (p.tasks?.some((task) => !task.done && !task.blocking)) {
      flags.push('Scope change to quote');
    }

    if (p.tasks?.some((task) => !task.done && task.due < now)) {
      flags.push('Task overdue');
    }
    const spent = (p.costs || []).reduce((sum, item) => sum + item.amount, 0);
    costs += spent;

    if (!p.costs?.length) {
      flags.push('Costs missing');
    }

    if (p.deployment?.health === 'down') {
      flags.push('Deployment down');
    }

    if (p.inputs?.some((item) => item.due <= now && !['approved', 'waived'].includes(item.status))) {
      flags.push('Input review due');
    }

    if (p.ready?.target && p.ready.target <= now && !p.finalAccepted) {
      flags.push('Delivery target reached');
    }

    if (p.usage?.some((item) => item.status === 'failed')) {
      flags.push('Check failed issue sheet and rollback');
    }

    for (const ticket of p.tickets || []) {
      if (ticket.replies?.length && ticket.at) {
        responseHours += (ticket.replies[0].at - ticket.at) / 3600000;
        responded++;
      }

      if (ticket.status !== 'closed' && (!p.end || now < p.end)) {
        openTickets++;
        unanswered += Number(!ticket.replies?.length);
        late += Number(!ticket.replies?.length && !!ticket.due && ticket.due <= now);
        const priority = ticket.replies?.length ? 'Reply recorded' : ticket.due <= now ? 'Overdue' : 'Awaiting reply';
        queue.push({ due: ticket.due, html: `<p><a href="/crm?project=${row._id}#support">${escape(p.terms.customer)} · ${escape(ticket.tag)}</a>
          · ${ticket.due ? priority + ' · ' + new Date(ticket.due).toUTCString() : 'Review sender and set deadline'}</p>` });
      }
    }

    if (p.tickets?.some((item) => item.status === 'draft' || (item.status === 'open' && !item.replies?.length && item.due <= now))) {
      flags.push('Review support');
    }

    if (p.end && p.end <= now) {
      ended++;

      if (!p.exit || (p.revokeDue <= now && !p.revocation)) {
        flags.push('Check offboarding');
      }
    } else if (p.handover) {
      recurring += p.terms.monthly;
      minutes += allowance(p, now).remaining;

      if (!p.review && p.reviewDue <= now) {
        flags.push('Client review due');
      }
    }

    projects.push(`<article><a href="/crm?project=${row._id}">${escape(p.terms.customer)}</a>
      <p>${money(spent)} costs · ${flags.join(' · ') || 'No pending checks'}</p>
      ${report ? `<p>${money(stats.cash - stats.recurring)} setup collected · ${money(stats.recurring)} service collected · ${money(stats.pending)} pending or failed</p>
      <p>${stats.contribution === null ? 'Contribution unavailable. Check receipts, costs and exceptions.' :
        money(stats.contribution) + ' contribution · ' + stats.margin + '% margin' +
        (stats.hourly === null ? '' : ' · ' + money(stats.hourly) + ' collected per logged hour')}</p>` : ''}
      ${stats.remaining === null ? '' : '<p>' + stats.remaining.toFixed(1) + ' estimated build hours left</p>'}</article>`);
  }

  const breakdown = [...cohorts].map(([name, g]) => `<article><h2>${escape(name)}</h2>
    <p>${g.booked} booked · ${g.attended} attended · ${g.qualified} qualified · ${g.proposed} proposed · ${g.won} won</p>
    <strong>${Math.round(100 * g.attended / g.booked)}% attendance · ${Math.round(100 * g.won / g.booked)}% won</strong>
    ${report ? '<p>' + g.paid + ' matched deposits · ' + Math.round(100 * g.paid / g.booked) + '% paid conversion</p>' : ''}</article>`);

  return ownerPage(`<div class="report"><h1>Business overview</h1>
    <p>Check delivery risks, compare forecast fees with payments and review sales outcomes.</p>
    <nav class="jump" aria-label="Business reports"><a href="#projects">Client profitability</a><a href="#payments">Payments</a>
      <a href="#support">Support queue</a><a href="#conversion">Sales conversion</a></nav>
    <div class="grid"><section id="projects"><h2>Project reviews</h2>
    <p>Estimated contribution uses all matched receipts less all recorded costs. Missing expenses inflate margins. Day entries count as seven cost-equivalent hours.</p>
    <p>Open a client to manage inputs, milestones and support.</p>
    ${projects.join('') || '<p>No projects started. Open a won client’s brief to create the onboarding checklist after verifying the deposit.</p>'}</section>
    <aside><h2>Service forecast</h2><p>${money(recurring)} per month from recorded handovers · ${ended} ended</p>
    <p>${minutes} included minutes remaining across active cycles.</p>
    <p>${money(costs)} recorded project costs to date.</p>
    <p>${money(12 * recurring)} annualised forecast · ${committed.toFixed(1)} build hours remaining · ${unplanned} without estimates</p>
    ${report ? '<p>Started projects · ' + money(recurringCash) + ' service payments collected · ' + money(outstanding) + ' pending or failed invoices</p>' : ''}
    <section id="payments">${await payments(report, db)}
    <p>To prepare a payment request, open the client’s signed quote.</p>
    <a href="/crm?report=stripe-sandbox">Review Stripe sandbox payments</a></section></aside></div>
    <section id="support"><h2>Support queue · ${openTickets}</h2><p>${workspace}</p>
    <p>${unanswered} awaiting reply · ${late} overdue · ${responded ? (responseHours / responded).toFixed(1) + 'h average to first recorded reply' : 'No reply history yet'}</p>
    ${queue.sort((a, b) => a.due - b.due).map((item) => item.html).join('') || '<p>No active tickets.</p>'}</section>
    <h2 id="conversion">Bookings by CRM intake month</h2><p>Includes cancellations. Each recorded stage counts once per booking.
    ${enquiries} separate enquiries excluded.</p>${breakdown.join('') || '<p>No synced bookings yet.</p>'}</div>`, '', 'Business overview');
}
