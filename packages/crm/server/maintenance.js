import { check, pennies } from './commercial.js';
import { nextMonth } from './billing.js';

export const fields = ['name', 'fee', 'fixes', 'data', 'frequency', 'calls', 'duration', 'email', 'response'];
export const maxPlans = 12;

export function defaults() {
  return [
    { name: 'Essential', fee: 35000, fixes: 120, data: 120, frequency: 'Monthly',
      calls: 'Monthly', duration: 30, email: 'Standard', response: '2 UK working days' },
    { name: 'Enhanced', fee: 55000, fixes: 240, data: 240, frequency: 'Weekly',
      calls: 'Fortnightly', duration: 30, email: 'Priority', response: '1 UK working day' },
  ];
}

export function readPlans(form, minimum) {
  const count = form.getAll('plan.name').length;
  check(count > 0 && count <= maxPlans);
  const columns = {};

  for (const field of fields) {
    columns[field] = form.getAll('plan.' + field);
    check(columns[field].length === count);
  }

  const names = new Set();

  return columns.name.map((_, index) => {
    const plan = {};

    for (const field of fields) {
      const value = columns[field][index].trim();
      check(value && value.length <= (field === 'response' ? 1200 : 80) &&
        !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(value));
      plan[field] = value;
    }

    const key = plan.name.toLowerCase();
    check(!names.has(key));
    names.add(key);
    plan.fee = pennies(plan.fee);
    check(plan.fee >= Math.max(minimum, key === 'enhanced' ? 55000 : 35000));

    for (const field of ['fixes', 'data', 'duration']) {
      check(/^\d{1,5}$/.test(plan[field]) && Number(plan[field]) <= (field === 'duration' ? 1440 : 44640));
      plan[field] = Number(plan[field]);
    }

    return plan;
  });
}

export function applyPlan(terms, plan) {
  terms.plan = plan;
  terms.monthly = plan.fee;
  terms.response = plan.response;
  terms.services = [...terms.extras];

  if (plan.fixes) {
    terms.services.push({ id: 'fixes', name: 'Minor fixes and adjustments', minutes: plan.fixes });
  }

  if (plan.data) {
    terms.services.push({ id: 'data', name: 'Data corrections', minutes: plan.data });
  }
}

export function maintenanceView(project, now, allowance) {
  const { plan } = project.terms;

  if (!plan || !project.handover || now < project.handover.at) {
    return null;
  }

  const { from, services } = allowance(project, now);
  const start = project.handover.at;
  const date = new Date(from);
  const anchor = new Date(start);
  const months = (date.getUTCFullYear() - anchor.getUTCFullYear()) * 12 + date.getUTCMonth() - anchor.getUTCMonth();
  const reset = nextMonth(start, months + 1);
  const interval = new Map([['weekly', 7], ['fortnightly', 14]]).get(plan.frequency.toLowerCase());
  const period = interval * 86400000;
  const review = interval ? start + (Math.floor((now - start) / period) + 1) * period : reset;

  return { plan, reset, review, services };
}
