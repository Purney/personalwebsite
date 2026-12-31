import { settlement, projectTerms } from '../../../packages/crm/server/live-project.js';
import { liveConfigured, liveReport } from '../../../packages/crm/server/stripe-live.js';
import { clientMode } from '../../../packages/crm/server/client-area.js';
import { digest } from '../../../packages/crm/server/commercial.js';
import { escape } from './guidance.js';

export async function paymentEvidence(db, rows) {
  const bank = rows.some((row) => row.quote?.terms?.method === 'BACS');

  if ((!bank && !liveConfigured()) || !rows.some((row) => row.quote?.signature)) {
    return null;
  }

  try {
    const report = await liveReport(db);
    const agreements = rows.filter((row) => row.quote?.id).map((row) => digest(row.quote.id));
    const bindings = await db.collection('preferences').find({
      _id: /^live-binding:/, agreement: { $in: agreements },
    }, { projection: { agreement: 1, stage: 1 } }).toArray();
    bindings.push(...report.rows.filter((item) => item.method === 'BACS'));
    return { ...report, bindings };
  } catch {
    return null;
  }
}

export function nextStep(row, report, now = Date.now()) {
  const key = encodeURIComponent(row._id);
  const brief = '/crm?brief=' + key;
  const quote = '/crm?quote=' + key;
  const project = '/crm?project=' + key;
  const sales = brief + '#pipeline';
  const p = row.project;
  const deal = row.quote;
  const stage = row.sales?.stage;
  const step = (label, action, href) => ({ label, action, href });

  if (row.manual === 'client') {
    return step('Existing client', 'View client', '/crm?clients=' + row.contactId);
  }

  if (row.review || row.salesHold || row.sales?.optedOut) {
    return step('Review required', 'Check contact status', sales);
  }

  if (row.status === 'cancelled' || row.outcome === 'unsuccessful' || ['lost', 'dormant'].includes(stage)) {
    return step(stage === 'dormant' ? 'Dormant' : 'Closed', 'Review history', sales);
  }

  if (deal?.signature) {
    if (stage !== 'won' || row.outcome !== 'client') {
      return step('Agreement signed', 'Review sale outcome', sales);
    }

    if (!projectTerms(row)) {
      return step('Agreement on hold', 'Check signed version', quote);
    }

    if (p?.end || p?.revocation) {
      return step('Service ending', 'Review offboarding', project + (p.handover ? '#support' : ''));
    }

    if (p?.member?.suspended) {
      return step('Access suspended', 'Review contact', project + '#contacts');
    }

    const missing = report ? settlement(row, report) : null;
    if (report?.bindings && (!report.unmatchedReversals || deal.terms?.method === 'BACS') && deal.id && !p && missing.includes('deposit')) {
      const linked = (entry) => entry.agreement === digest(deal.id) && entry.stage === 'deposit';
      const invoices = report.rows.filter(linked);

      if (!invoices.length && !report.bindings.some(linked)) {
        return step('Agreement signed', 'Prepare deposit invoice', quote + '#billing');
      }

      if (report.bindings.some(linked) && (!invoices.length || invoices.every((item) => item.state === 'Pending'))) {
        return step('Deposit outstanding', 'Review invoice', quote + '#billing');
      }
    }

    if (!missing || missing.includes('reversal review') || missing.includes('deposit')) {
      return step(!missing ? 'Payment unverified' : 'Payment review', 'Review billing', quote + '#billing');
    }

    if (!p) {
      return step('Deposit received', 'Start onboarding', project + '#onboard');
    }

    if (p.invitation && !p.member) {
      return step(p.invitation.expires > now ? 'Invitation pending' : 'Invitation expired', 'Manage invitation', project + '#contacts');
    }

    if (!p.member && clientMode() && !p.ready) {
      return step('Onboarding', 'Invite client', project + '#contacts');
    }

    if (!p.ready) {
      const received = p.inputs.filter((input) => input.status === 'received').length;
      if (received) {
        return step('Onboarding · ' + received + ' awaiting review', 'Review submissions', project + '#onboarding');
      }

      const count = p.inputs.filter((input) => ['approved', 'waived'].includes(input.status)).length;
      return step('Onboarding · ' + count + '/' + p.inputs.length + ' reviewed', 'Review inputs', project + '#onboarding');
    }

    if (p.handover) {
      const open = (p.tickets || []).filter((ticket) => ticket.status !== 'closed').length;
      return step('In service · ' + open + ' open requests', 'Manage support', project + '#support');
    }

    if (p.finalAccepted) {
      if (missing.length) {
        return step('Final approval', missing.includes('balance') ? 'Review balance' : 'Review subscription', quote + '#billing');
      }

      return step('Payments matched', 'Review handover', project + '#handover');
    }

    if (p.sharedDemo) {
      return step(p.sharedDemo.decision ? 'Feedback received' : 'Awaiting client decision', 'Review demo', project + '#demos');
    }

    if (p.milestones?.length) {
      return step('Demo recorded', 'Review demo', project + '#demos');
    }

    if (p.tasks?.some((task) => task.blocking) && p.tasks.every((task) => !task.blocking || task.done)) {
      return step('Build tasks complete', 'Plan demo', project + '#demos');
    }

    return step(p.plan ? 'Implementation' : 'Inputs confirmed', p.plan ? 'Review delivery' : 'Plan delivery', project + '#delivery');
  }

  if (deal?.versions?.length) {
    const latest = deal.versions.at(-1);
    if (latest.terms.expires <= now) {
      return step('Quote expired', 'Revise quote', quote);
    }

    return deal.approval?.hash === latest.hash
      ? latest.terms?.plans && !latest.terms.plan
        ? step('Plans approved', 'Record plan choice', quote + '#agreement')
        : step('Quote approved', 'Record signature', quote + '#agreement')
      : step('Quote drafted', 'Review quote', quote);
  }

  if (row.status === 'enquiry') {
    return step('Enquiry', 'Review enquiry', brief);
  }

  if (row.sales?.attendance === 'missed') {
    return step('Missed call', 'Review follow-up', sales);
  }

  if (['qualified', 'proposed'].includes(stage)) {
    return step('Qualified', 'Prepare quote', quote);
  }

  if (stage === 'attended' || row.sales?.attendance === 'attended') {
    return step('Discovery complete', 'Review qualification', sales);
  }

  return row.start && Number(row.start) <= now
    ? step('Call due', 'Check attendance', sales)
    : step('Call booked', 'Prepare for call', brief + '#research');
}

export function actionBar(row, report) {
  const { label, href, action } = nextStep(row, report);
  return `<div class="next-step"><strong>${escape(label)}</strong><a class="open" href="${escape(href)}">${escape(action)} →</a></div>`;
}
