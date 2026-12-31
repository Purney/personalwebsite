import { balances, bankEvidence, bankInvoices } from '../../../../packages/crm/server/bank.js';
import { ownerPage } from '../dashboard.js';
import { economics } from '../../../../packages/crm/server/economics.js';
import { escape } from '../guidance.js';
import { offers } from '../../../../packages/crm/server/research.js';
import { validSource } from '../../../../packages/crm/server/live-research.js';
import { allowance } from '../../../../packages/crm/server/live-project.js';
import { liveApi, liveConfigured, liveReport } from '../../../../packages/crm/server/stripe-live.js';

const currency = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
const month = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', month: 'short', year: 'numeric' });

export function money(pence) {
  return currency.format(pence / 100);
}

export async function payments(report, db) {
  if (!liveConfigured()) {
    return '<h2>Live Stripe payments</h2><p>Live Stripe reconciliation is off. Verified revenue and paid conversion are unavailable.</p>';
  }

  const connected = await liveApi(process.env).then(() => true, () => false);
  if (!report) {
    return '<h2>Payment evidence unavailable</h2><p>Retry before relying on any cash totals.</p>';
  }

  const { matchedPence, rows, unmatchedReversals } = report;
  const review = rows.filter((item) => item.method !== 'BACS' && !['Matched', 'Void', 'Pending'].includes(item.state));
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

const ukMonth = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit' });

function period(date) {
  const [mm, year] = ukMonth.format(date).split('/');
  return year + '-' + mm;
}

export function serviceTrend(projects, current) {
  const dates = new Set([period(current)]);

  for (const project of projects) {
    dates.add(period(project.start));

    if (project.end && project.end <= current) {
      dates.add(period(project.end));
    }
  }

  return [...dates].sort().reverse().map((key) => {
    const opening = projects.filter((p) => period(p.start) < key && (!p.end || period(p.end) >= key));
    const lost = opening.filter((p) => p.end && p.end <= current && period(p.end) === key);
    const started = projects.filter((p) => period(p.start) === key);
    const churn = opening.length ? Math.round(100 * lost.length / opening.length) + '%' : 'No opening base';
    const lostFees = lost.reduce((sum, p) => sum + p.fee, 0);

    return { key, started: started.length, churn, lostFees, lost: lost.length, opening: opening.length };
  });
}

export async function businessReport(db, now = Date.now(), selected) {
  const report = liveConfigured() ? await liveReport(db).catch(() => null) : null;
  const invoices = await bankInvoices(db);
  const bank = balances(invoices);
  const transfers = { rows: bankEvidence(invoices) };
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
  const periods = new Set();
  const services = [];
  const queue = [];
  let recurring = 0;
  let ended = 0;
  let costs = 0;
  let minutes = 0;
  let enquiries = 0;
  const records = db.collection('opportunities').find({ manual: { $ne: 'client' } }, { projection: {
    createdAt: 1, kind: 1, status: 1, 'sales.history.label': 1, 'project.terms.customer': 1,
    'project.deployment.observed': 1, parentSource: 1, projectName: 1,
    'project.terms.plan.name': 1, 'project.terms.services': 1, 'project.usage.service': 1,
    'project.terms.monthly': 1, 'project.costs.amount': 1, 'project.deployment.health': 1,
    'project.inputs.status': 1, 'project.inputs.due': 1, 'project.tickets.status': 1, 'project.tickets.due': 1,
    'project.usage.from': 1, 'project.usage.included': 1, 'project.handover.at': 1, 'project.end': 1,
    'project.tickets.tag': 1, 'project.tickets.replies.at': 1, 'project.usage.status': 1,
    'project.tickets.at': 1, 'quote.id': 1, 'quote.signature.hash': 1, 'quote.terms.method': 1, 'project.plan.hours': 1,
    'project.costs.kind': 1, 'project.costs.minutes': 1, 'project.tasks.blocking': 1, 'project.tasks.done': 1,
    'project.tasks.due': 1, 'project.tickets.needsReview': 1, 'project.tasks.approval.at': 1,
    'project.tasks.estimates.hours': 1, 'project.terms.offer': 1,
    'project.reviewDue': 1, 'project.review.at': 1, 'project.exit.at': 1, 'project.revokeDue': 1,
    'project.revocation.at': 1, 'project.ready.target': 1, 'project.finalAccepted.at': 1,
  } }).sort({ createdAt: -1 });

  for await (const row of records) {
    if (!validSource(row._id) || !row._id.startsWith('booking:')) {
      enquiries++;
      continue;
    }

    const intake = period(row.createdAt);
    periods.add(intake);
    const key = month.format(row.createdAt) + ' · ' + offers[row.kind];
    const group = (!row.parentSource && cohorts.get(key)) || { booked: 0, attended: 0, qualified: 0, proposed: 0, won: 0, paid: 0 };
    const evidence = row.quote?.terms?.method === 'BACS' ? transfers : report;
    const stats = economics(row, evidence);
    group.paid += Number(stats.paid);
    const history = new Set(row.sales?.history?.map((entry) => entry.label));
    group.booked++;

    for (const step of ['attended', 'qualified', 'proposed', 'won']) {
      if (history.has(step === 'attended' ? 'Confirm attendance' : 'Mark ' + step)) {
        group[step]++;
      }
    }

    if (!row.parentSource && (!selected || selected === intake)) {
      cohorts.set(key, group);
    }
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

    if (p.deployment?.health === 'down' || p.deployment?.observed === 'down') {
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
        unanswered += Number(ticket.needsReview || !ticket.replies?.length);
        late += Number(!ticket.replies?.length && !!ticket.due && ticket.due <= now);
        const priority = ticket.needsReview ? 'New client reply' : ticket.replies?.length ? 'Reply recorded'
          : ticket.due <= now ? 'Overdue' : 'Awaiting reply';
        queue.push({ due: ticket.due, html: `<p><a href="/crm?project=${row._id}#support">${escape(p.terms.customer)} · ${escape(ticket.tag)}</a>
          · ${ticket.due ? priority + ' · ' + new Date(ticket.due).toUTCString() : 'Review sender and set deadline'}</p>` });
      }
    }

    if (p.tickets?.some((item) => item.needsReview || item.status === 'draft' ||
      (item.status === 'open' && !item.replies?.length && item.due && item.due <= now))) {
      flags.push('Review support');
    }

    if (p.handover && p.handover.at <= now) {
      services.push({ start: p.handover.at, end: p.end, fee: p.terms.monthly });
    }

    if (p.end && p.end <= now) {
      ended++;

      if (!p.exit || (p.revokeDue <= now && !p.revocation)) {
        flags.push('Check offboarding');
      }
    } else if (p.handover) {
      recurring += p.terms.monthly;

      if (p.end) {
        flags.push('Notice received · review the exit plan');
      } else if (p.tickets?.filter((item) => item.tag === 'New work' && item.status !== 'draft').length >= 2) {
        flags.push('Repeated new work · review a separate ' +
          (p.terms.offer === 'detail' ? 'workflow automation' : 'implementation') + ' proposal');
      }
      minutes += allowance(p, now).remaining;

      if (!p.review && p.reviewDue <= now) {
        flags.push('Client review due');
      }
    }

    projects.push(`<article><a href="/crm?project=${row._id}">${escape(p.terms.customer)}${row.projectName ? ' · ' + escape(row.projectName) : ''}</a>
      ${p.terms.plan ? '<p>' + escape(p.terms.plan.name) + ' · ' + money(p.terms.monthly) + '/month</p>' : ''}
      <p>${money(spent)} costs · ${flags.join(' · ') || 'No pending checks'}</p>
      ${evidence ? `<p>${money(stats.cash - stats.recurring)} setup collected · ${money(stats.recurring)} service collected · ${money(stats.pending)} pending or failed</p>
      <p>${stats.contribution === null ? 'Contribution unavailable. Check receipts, costs and exceptions.' :
        money(stats.contribution) + ' contribution · ' + stats.margin + '% margin' +
        (stats.hourly === null ? '' : ' · ' + money(stats.hourly) + ' collected per logged hour')}</p>` : ''}
      ${stats.remaining === null ? '' : '<p>' + stats.remaining.toFixed(1) + ' estimated build hours left</p>'}</article>`);
  }

  const breakdown = [...cohorts].map(([name, g]) => `<article><h2>${escape(name)}</h2>
    <p>${g.booked} booked · ${g.attended} attended · ${g.qualified} qualified · ${g.proposed} proposed · ${g.won} won</p>
    <p><meter aria-label="Attendance" value="${g.attended}" max="${g.booked}"></meter>
      ${Math.round(100 * g.attended / g.booked)}% attendance</p>
    <p><meter aria-label="Won" value="${g.won}" max="${g.booked}"></meter>
      ${Math.round(100 * g.won / g.booked)}% won</p>
    ${report ? '<p>' + g.paid + ' matched deposits · ' + Math.round(100 * g.paid / g.booked) + '% paid conversion</p>' : ''}</article>`);

  const navigation = [...periods].sort().reverse().map((value) =>
    '<a href="/crm?report=overview-' + value + '#conversion">' + value + '</a>').join(' · ');
  const trend = serviceTrend(services, now).map((item) => `<li>${item.key} · ${item.started} starts ·
    ${item.lost} lost from ${item.opening} opening agreements · ${item.churn} · ${money(item.lostFees)} monthly fees lost</li>`);
  const capacity = Number(process.env.CRM_WEEKLY_HOURS);
  const workload = committed + minutes / 60;

  return ownerPage(`<div class="report"><h1>Business overview</h1>
    <p>Check delivery risks, compare forecast fees with payments and review sales outcomes.</p>
    <nav class="jump" aria-label="Business reports"><a href="#projects">Client profitability</a><a href="/crm?report=payments">Payments</a>
      <a href="#support">Support queue</a><a href="#conversion">Sales conversion</a></nav>
    <div class="grid"><section id="projects"><h2>Project reviews</h2>
    <p>Estimated contribution uses linked Stripe and BACS receipts less all recorded costs. Missing expenses inflate margins. Day entries count as seven cost-equivalent hours.</p>
    <p>Open a client to manage inputs, milestones and support.</p>
    ${projects.join('') || '<p>No projects started. Open a won client’s brief to create the onboarding checklist after verifying the deposit.</p>'}</section>
    <aside><h2>Service forecast</h2><p>${money(recurring)} per month from recorded handovers · ${ended} ended</p>
    <p>${minutes} included minutes remaining across active cycles.</p>
    <p>${money(costs)} recorded project costs to date.</p>
    <details><summary>Service churn by UK month</summary>
      <p>Months with activity and the current month to date. Losses count agreements active at the beginning of the month.</p>
      <ul>${trend.join('')}</ul></details>
    <p>${workload.toFixed(1)} hours of estimated build work and unused current allowances combined.
      ${capacity > 0 && capacity <= 168 ? (workload / capacity).toFixed(1) + ' weeks at ' + capacity + 'h per week, excluding unestimated work.'
        : 'Weekly capacity unset.'}</p>
    <p>${money(12 * recurring)} annualised forecast · ${committed.toFixed(1)} build hours remaining · ${unplanned} without estimates</p>
    ${report ? '<p>Started projects · ' + money(recurringCash) + ' service payments collected · ' + money(outstanding) + ' pending or failed invoices</p>' : ''}
    <section id="payments"><h2>Bank transfers</h2>
    <p>${money(bank.paid)} received · ${money(bank.due)} outstanding</p>
    <a href="/crm?report=payments">Manage payments</a>
    ${await payments(report, db)}
    <p>To prepare a payment request, open the client’s signed quote.</p>
    <a href="/crm?report=stripe-sandbox">Review Stripe sandbox payments</a></section></aside></div>
    <section id="support"><h2>Support queue · ${openTickets}</h2><p>${workspace}</p>
    <p>${unanswered} awaiting reply · ${late} overdue · ${responded ? (responseHours / responded).toFixed(1) + 'h average to first recorded reply' : 'No reply history yet'}</p>
    ${queue.sort((a, b) => a.due - b.due).map((item) => item.html).join('') || '<p>No active tickets.</p>'}</section>
    <h2 id="conversion">Bookings by CRM intake month</h2>
    <p>Filter bookings only · ${escape(selected || 'All months')}. Project and billing totals above remain unchanged.</p>
    <nav aria-label="Booking month"><a href="/crm?report=overview#conversion">All months</a> ${navigation}</nav>
    <p>Includes cancellations. Each recorded stage counts once per booking.
    ${enquiries} separate enquiries excluded.</p>${breakdown.join('') || '<p>No synced bookings yet.</p>'}</div>`, '', 'Business overview');
}
