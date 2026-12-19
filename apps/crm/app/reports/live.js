import { ownerPage } from '../dashboard.js';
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

async function payments(db) {
  if (!liveConfigured()) {
    return '<h2>Live Stripe payments</h2><p>Live Stripe reconciliation is off. Verified revenue and paid conversion are unavailable.</p>';
  }

  const connected = await liveApi(process.env).then(() => true, () => false);
  const { matchedPence, rows, unmatchedReversals } = await liveReport(db);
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
  const cohorts = new Map();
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
    'project.reviewDue': 1, 'project.review.at': 1, 'project.exit.at': 1, 'project.revokeDue': 1,
    'project.revocation.at': 1, 'project.ready.target': 1, 'project.finalAccepted.at': 1,
  } }).sort({ createdAt: -1 });

  for await (const row of records) {
    if (!validSource(row._id) || !row._id.startsWith('booking:')) {
      enquiries++;
      continue;
    }

    const key = month.format(row.createdAt) + ' · ' + offers[row.kind];
    const group = cohorts.get(key) || { booked: 0, attended: 0, qualified: 0, proposed: 0, won: 0 };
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
      if (ticket.status !== 'closed' && (!p.end || now < p.end)) {
        const priority = ticket.replies?.length ? 'Reply recorded' : ticket.due <= now ? 'Overdue' : 'Awaiting reply';
        queue.push({ due: ticket.due, html: `<p><a href="/crm?project=${row._id}#support">${escape(p.terms.customer)} · ${escape(ticket.tag)}</a>
          · ${priority} · ${new Date(ticket.due).toUTCString()}</p>` });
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
      <p>${money(spent)} costs · ${flags.join(' · ') || 'No pending checks'}</p></article>`);
  }

  const breakdown = [...cohorts].map(([name, g]) => `<article><h2>${escape(name)}</h2>
    <p>${g.booked} booked · ${g.attended} attended · ${g.qualified} qualified · ${g.proposed} proposed · ${g.won} won</p>
    <strong>${Math.round(100 * g.attended / g.booked)}% attendance · ${Math.round(100 * g.won / g.booked)}% won</strong></article>`);

  return ownerPage(`<div class="report"><h1>Business overview</h1>
    <p>Check delivery risks, compare forecast fees with payments and review sales outcomes.</p>
    <div class="grid"><section id="projects"><h2>Project reviews</h2>
    <p>Open a client to manage inputs, milestones and support.</p>
    ${projects.join('') || '<p>No projects started. Open a won client’s brief to create the onboarding checklist after verifying the deposit.</p>'}</section>
    <aside><h2>Service forecast</h2><p>${money(recurring)} per month from recorded handovers · ${ended} ended</p>
    <p>${minutes} included minutes remaining across active cycles.</p>
    <p>${money(costs)} recorded project costs to date.</p>
    <section id="payments">${await payments(db)}
    <p>To prepare a payment request, open the client’s signed quote.</p>
    <a href="/crm?report=stripe-sandbox">Review Stripe sandbox payments</a></section></aside></div>
    <section id="support"><h2>Support queue · ${queue.length}</h2>
    ${queue.sort((a, b) => a.due - b.due).map((item) => item.html).join('') || '<p>No active tickets.</p>'}</section>
    <h2>Bookings by CRM intake month</h2><p>Includes cancellations. Each recorded stage counts once per booking.
    ${enquiries} separate enquiries excluded.</p>${breakdown.join('') || '<p>No synced bookings yet.</p>'}</div>`, '', 'Business overview');
}
