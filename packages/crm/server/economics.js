import { digest } from './commercial.js';

export function economics(row, report) {
  const project = row.project;
  const entries = project?.costs || [];
  const costs = entries.reduce((total, item) => total + item.amount, 0);
  const labour = entries.reduce((sum, item) => sum + (item.kind === 'day' ? 420 : item.minutes || 0), 0);
  const agreement = row.quote?.id && digest(row.quote.id);
  const receipts = report && agreement && row.quote.signature?.hash
    ? report.rows.filter((item) => item.agreement === agreement && item.quoteHash === row.quote.signature.hash)
    : [];
  const matched = receipts.filter((item) => item.state === 'Matched');
  const sum = (items) => items.reduce((total, item) => total + item.amount, 0);
  const approved = (project?.tasks || []).reduce((total, task) =>
    total + (task.approval ? task.estimates.at(-1).hours : 0), 0);
  const partial = receipts.filter((item) => item.method === 'BACS' && item.state === 'Pending');
  const partialCash = (items) => items.reduce((total, item) => total + item.paid, 0);
  const cash = sum(matched) + partialCash(partial);
  const recurring = sum(matched.filter((item) => item.stage === 'monthly')) +
    partialCash(partial.filter((item) => item.stage === 'monthly'));
  const pending = sum(receipts.filter((item) => item.unpaidRenewal || ['Pending', 'Payment failed'].includes(item.state))) - partialCash(partial);
  const review = receipts.some((item) => !['Matched', 'Void', 'Pending'].includes(item.state));
  const contribution = !cash || !entries.length || review || (report?.unmatchedReversals && !receipts.every((item) => item.method === 'BACS')) ? null : cash - costs;

  return {
    cash, recurring, pending, costs, review, contribution,
    paid: matched.some((item) => item.stage === 'deposit'),
    margin: contribution === null ? null : Math.round(contribution * 100 / cash),
    hourly: labour && contribution !== null ? Math.round(cash * 60 / labour) : null,
    remaining: project?.plan && !project.finalAccepted
      ? Math.max(0, project.plan.hours + approved - entries.reduce((hours, item) =>
        hours + (item.kind === 'day' ? 7 : item.kind === 'hours' ? item.minutes / 60 : 0), 0)) : null,
  };
}
