import { check, digest } from './commercial.js';
import { quoteContext } from './live-quotes.js';

// Prepare a payload only. No OAuth credentials, provider requests or send path.
export function draftEnvelope(row, signer, templateId, now = Date.now()) {
  const { latest, binding, reason } = quoteContext(row);
  const approval = row.quote?.approval;
  check(!reason && latest && approval && !row.quote.envelope && approval.hash === latest.hash &&
    digest(latest.terms) === latest.hash && latest.terms.binding === binding &&
    now >= approval.at && now < latest.terms.expires && signer._id === row.contactId &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(signer.email) && signer.name?.trim() &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(templateId));

  const t = latest.terms;
  const pounds = (pence) => 'GBP ' + (pence / 100).toFixed(2);
  const values = {
    customer: t.customer, offer: t.offer === 'detail' ? 'Technical Document Search' : 'Workflow Automation',
    outcome: t.outcome, target: t.target, scope: t.scope, inputs: t.prerequisites,
    exclusions: t.exclusions, acceptance: t.acceptance, response: t.response,
    setup: pounds(t.setup), monthly: pounds(t.monthly), deposit: pounds(t.deposit), balance: pounds(t.balance),
    hourly: pounds(t.hourly), daily: pounds(t.daily), support: t.support, overage: t.overage,
    tax: t.tax, payment: t.payment, serviceStart: t.serviceStart, ownership: t.ownership,
    invoiceDays: String(t.invoiceDays), noticeMonths: String(t.noticeMonths),
    expires: new Date(t.expires).toISOString(), version: String(t.version), fingerprint: latest.hash,
  };
  check(Object.values(values).every((value) => typeof value === 'string' && value.trim()));

  return {
    status: 'created', templateId, emailSubject: 'Implementation quote · version ' + t.version,
    templateRoles: [{
      roleName: 'Client', email: signer.email, name: signer.name,
      tabs: { textTabs: Object.entries(values).map(([tabLabel, value]) => ({ tabLabel, value, locked: 'true' })) },
    }],
  };
}
