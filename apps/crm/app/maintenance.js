import { randomBytes } from 'node:crypto';
import { defaults, maxPlans } from '../../../packages/crm/server/maintenance.js';
import { escape } from './guidance.js';

function card(plan) {
  const input = (id, label, attributes = '') => `<label>${label}
    <input required name="plan.${id}" ${attributes} value="${escape(id === 'fee' ? (plan.fee / 100).toFixed(2) : plan[id])}"></label>`;
  const minutes = 'type="number" min="0" max="44640"';
  return `<fieldset class="tier"><legend>Maintenance plan</legend>
    <div class="fees">${input('name', 'Plan name', 'maxlength="80"')}
    ${input('fee', 'Monthly fee (£)', 'type="number" min="350" max="9999999.99" step=".01"')}
    ${input('fixes', 'Minor fixes · minutes/month', minutes)}
    ${input('data', 'Data corrections · minutes/month', minutes)}
    ${input('frequency', 'Data update frequency', 'maxlength="80"')}
    ${input('email', 'Email support', 'maxlength="80"')}
    ${input('calls', 'Call frequency', 'maxlength="80"')}
    ${input('duration', 'Minutes per call', 'type="number" min="0" max="1440"')}</div>
    ${input('response', 'Initial response target and working hours', 'maxlength="1200"')}
    <p data-estimate></p>
    <button type="button" data-remove>Remove plan</button></fieldset>`;
}

export function planEditor(values = {}) {
  const [base, enhanced] = defaults();
  const plans = values.plans || (values.monthly || values.response ? [{
    ...base, name: 'Project service', fee: values.monthly || base.fee, response: values.response || base.response,
    fixes: 0, data: 0, duration: 0, calls: 'By agreement', email: 'As agreed', frequency: 'By agreement',
  }] : [base, enhanced]);

  return `<section data-plans><h2>Maintenance plans</h2>
    <p>Offer one plan or compare several. After the client chooses, prepare a single plan for signature. Only the signed price is billed.</p>
    <p>Hosting, maintenance, security updates and monitoring are included. Minimum £350 per month, or £550 for Enhanced. Enter 0 to exclude a time allowance.</p>
    <details><summary>Estimate monthly profitability</summary>
    <p>Private estimate only. Enter your own costs. Assumes full use of allowances and calls, before tax and other overheads. These figures aren’t saved.</p>
    <div class="fees"><label>Internal cost per hour (£)<input data-rate type="number" min="0" step=".01"></label>
    <label>Hosting and other monthly costs (£)<input data-cost type="number" min="0" step=".01"></label></div></details>
    <div data-list>${plans.map(card).join('')}</div>
    ${[base, enhanced, { ...base, name: '' }].map((item) =>
      '<template>' + card(item) + '</template><button type="button" data-add>Add ' + (item.name || 'custom plan') + '</button>').join(' ')}
    <p aria-live="polite"></p></section>`;
}

export const tierStyles = `
.quote .tier{min-width:0;border:1px solid var(--line);border-top:2px solid var(--accent);margin:1.5rem 0;padding:1rem}
.quote .tier legend{padding:0 .6rem;color:var(--accent)}
.quote [data-remove]{background:none;color:inherit;border:1px solid var(--line)}
.quote button:disabled{opacity:.5;cursor:default}
.quote .choice{border-top:1px solid var(--line);padding-block:.75rem;break-inside:avoid}
@media print{.quote .choice *{color:black}.quote #editor,.quote #billing{display:none}}
`;

export async function interactive(response) {
  const nonce = randomBytes(24).toString('base64');
  const headers = new Headers(response.headers);
  headers.set('Content-Security-Policy', headers.get('Content-Security-Policy') + "; script-src 'nonce-" + nonce + "'");
  const script = `<script nonce="${nonce}">
    for (const editor of document.querySelectorAll('[data-plans]')) {
      const list = editor.querySelector('[data-list]');
      const add = editor.querySelectorAll('[data-add]');
      const form = editor.closest('form');
      const rate = editor.querySelector('[data-rate]');
      const cost = editor.querySelector('[data-cost]');
      function refresh() {
        const count = list.children.length;
        const names = [...list.querySelectorAll('[name="plan.name"]')].map(input => input.value.trim().toLowerCase());
        [...list.children].forEach((field, i) => {
          const name = field.querySelector('[name="plan.name"]');
          name.setCustomValidity(names.indexOf(names[i]) === i ? '' : 'Use a different plan name.');
          field.querySelector('[name="plan.fee"]').min = names[i] === 'enhanced' ? 550 : 350;
          field.querySelector('[data-remove]').disabled = count === 1;
          const estimate = field.querySelector('[data-estimate]');
          estimate.textContent = '';

          if (rate.value && cost.value) {
            const read = key => field.querySelector('[name="plan.' + key + '"]').value;
            const calls = new Map([['weekly', 52 / 12], ['fortnightly', 26 / 12], ['monthly', 1]]).get(read('calls').trim().toLowerCase());
            const extras = [...form.querySelectorAll('[name$="Minutes"]')].reduce((sum, input) =>
              sum + (input.name === 'issueMinutes' && !form.querySelector('[name="issue"]').checked ? 0 : Number(input.value)), 0);
            const minutes = Number(read('fixes')) + Number(read('data')) + extras + (calls || 0) * Number(read('duration'));
            const profit = Number(read('fee')) - minutes / 60 * Number(rate.value) - Number(cost.value);
            estimate.textContent = calls === undefined && Number(read('duration')) ?
              'Estimate available for monthly, fortnightly or weekly calls.' :
              'Estimated monthly contribution £' + profit.toFixed(2) + ' · ' + (minutes / 60).toFixed(1) + ' hours';
          }
        });
        for (const button of add) {
          button.disabled = count >= ${maxPlans};
        }
        editor.querySelector('[aria-live]').textContent = count === 1 ? 'One plan for signature' : count + ' plans for comparison';
      }
      form.addEventListener('input', refresh);
      editor.addEventListener('click', event => {
        const target = event.target;
        if (target.matches('[data-add]') && list.children.length < ${maxPlans}) {
          list.append(target.previousElementSibling.content.cloneNode(true));
          list.lastElementChild.querySelector('input').focus();
        } else if (target.matches('[data-remove]') && list.children.length > 1) {
          target.closest('fieldset').remove();
          list.lastElementChild.querySelector('input').focus();
        }
        refresh();
      });
      refresh();
    }
  </script>`;
  const html = await response.text();
  return new Response(html.replace('</body>', script + '</body>'), { headers, status: response.status });
}

export function comparePlans(t, money) {
  return (t.plan ? [t.plan] : t.plans).map((plan) => `<div class="choice">
    <h3>${escape(plan.name)} · ${money(plan.fee)} per month</h3>
    <p>${plan.fixes} minutes of minor fixes per month · ${plan.data ? escape(plan.frequency) + ' data corrections (' + plan.data + ' minutes per month)' : 'No data allowance'}</p>
    <p>${escape(plan.email)} email support · Initial response within ${escape(plan.response)}
    ${plan.duration ? ' · ' + escape(plan.calls) + ' calls (' + plan.duration + ' minutes each)' : ''}</p>
    <b>Build and 12 months of service · ${money(t.setup + 12 * plan.fee)}</b></div>`).join('');
}
