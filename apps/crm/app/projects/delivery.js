import { acceptMilestone, logCost, milestone, release } from '../../../../packages/crm/server/costs.js';
import { check, pennies } from '../../../../packages/crm/server/commercial.js';

export function delivery({ deal, action, escape, money, now }) {
  if (!deal.ready || deal.ended) {
    return '';
  }

  const tasks = deal.tasks ?? [];
  const items = tasks.map((task, i) => {
    let next = '';

    if (!task.done) {
      if (task.kind === 'enhancement' && !task.authorised) {
        next = action('change' + i, 'Simulate client acceptance of ' + money(task.price), () => {
          task.authorised = now;
        });
      } else {
        next = action('done' + i, 'Complete task ' + (i + 1), () => {
          task.done = now;
        });
      }
    }

    return `<li>${escape(task.title)} · ${task.kind} · ${task.done ? 'Complete' : 'Open'}${next}</li>`;
  });
  const add = action('task', 'Add private task', ({ title, kind, price, impact }) => {
    check(['task', 'defect', 'enhancement'].includes(kind));
    const amount = pennies(price);
    check(kind === 'enhancement' ? amount > 0 : amount === 0);
    deal.tasks = [...tasks, { title, kind, price: amount, impact, blocking: kind !== 'enhancement', at: now }];
  }, { title: ['Task', ''], kind: ['Type · task, defect or enhancement', 'task'],
    impact: ['Scope and schedule impact', 'Within agreed scope'], price: ['Separate enhancement quote (£)', '0'] });

  const costs = deal.costs ?? [];
  const cost = action('cost', 'Log cost', (fields) => logCost(deal, fields), {
    ref: ['Unique work or receipt reference', ''], date: ['Date · YYYY-MM-DD', new Date(now).toISOString().slice(0, 10)],
    kind: ['Type · day, hours, processing, hosting, provider or fees', 'hours'],
    value: ['Hours, one day or expense (£)', '1'],
  });
  const deployment = deal.deployment;
  const deploy = action('deploy', 'Record deployment', ({ version, health }) => release(deal, version, health),
    { version: ['Release reference', ''], health: ['Health · healthy or down', 'healthy'] });
  const rollback = deployment?.rollback ? action('rollback', 'Record rollback to ' + deployment.rollback,
    () => release(deal, deployment.rollback, 'healthy')) : '';

  const latest = deal.milestones?.at(-1);
  const canFinish = deal.milestones?.some((item) => item.label === 'MVP demo' && item.accepted);
  const proposal = deal.finalAccepted ? '' : action('milestone', 'Save demo version', ({ demo, notes }) =>
    milestone(deal, canFinish ? 'Final demo' : 'MVP demo', demo, notes, now),
  { demo: ['Reviewed meeting reference', ''], notes: ['Private decisions and test results', ''] });
  let review = '';

  if (latest && !latest.accepted) {
    if (!latest.published) {
      review = action('publish', 'Publish milestone title only', () => {
        latest.published = now;
      });
    } else if (!tasks.some((task) => task.blocking && !task.done)) {
      review = action('acceptDemo', 'Simulate client approval of version ' + latest.version, () =>
        acceptMilestone(deal, latest.hash, deal.member.agreement, now));
    }
  }

  return `<section><h2>Implementation</h2><p>Acceptance · ${escape(deal.ready.acceptance)}</p>
    <ol>${(deal.milestones ?? []).map((item) => `<li>${item.label} v${item.version} · ${item.accepted ? 'Accepted' : item.published ? 'Published' : 'Private'}
    <small>${escape(item.demo)} · ${escape(item.notes)}</small></li>`).join('')}</ol>${review}${proposal}
    <details><summary>Private tasks and changes · ${tasks.filter((task) => !task.done).length} open</summary>
    <ul>${items.join('')}</ul>${add}</details>
    <details><summary>Costs · ${money(costs.reduce((total, item) => total + item.amount, 0))}</summary>
    <ul>${costs.map((entry) => `<li>${escape(entry.ref)} · ${entry.date} · ${money(entry.amount)}</li>`).join('')}</ul>${cost}</details>
    <details><summary>Hosting · ${deployment?.health ?? 'Awaiting release'}</summary>
    <p>${escape(deployment?.project ?? deal.id)} · ${escape(deployment?.version ?? 'No version')}</p>${deploy}${rollback}</details></section>`;
}
