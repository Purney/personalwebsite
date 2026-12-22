import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { dashboard } from '../apps/crm/app/dashboard.js';
import { screen as ownerScreen } from '../apps/crm/app/screen.js';
import { screen } from '../packages/crm/server/http.js';
import { portalOverview } from '../apps/portal/app/onboarding/overview.js';
import { projectRoute } from '../apps/crm/app/client-project.js';
import { welcome, clientPanel } from '../apps/crm/app/portal/client.js';
import { briefRoute } from '../apps/crm/app/live-brief.js';
import { quoteRoute } from '../apps/crm/app/quote.js';
import { businessReport } from '../apps/crm/app/reports/live.js';
import { digest } from '../packages/crm/server/commercial.js';

// Render fixtures offline. No browser profile, credentials or real data are needed.
delete process.env.CRM_STRIPE_LIVE_ENABLED;
const id = 'booking:' + 'a'.repeat(32);
const lead = {
  _id: id, name: 'Alex Morgan', company: 'North Quay Studio', status: 'confirmed', kind: 'detail',
  email: 'alex@example.invalid', createdAt: new Date(), start: new Date(), due: true,
  order: 12, updatedAt: new Date(), stage: 'Booked', next: { label: 'Confirm attendance', due: Date.now() },
};
const sample = {
  opportunities: [lead], activities: [], mailReady: true, email: true,
  unread: [{ _id: id + ':12:confirmed', source: id, type: 'confirmed', order: 12, createdAt: new Date() }],
  retention: [{ links: [lead], state: 'open' }],
};
const terms = { customer: lead.company, scope: 'Technical Document Search', version: 1, monthly: 35000 };
const hash = digest(terms);
const client = {
  ...lead, outcome: 'client', contactId: 'person', sales: { stage: 'won' },
  quote: { contact: 'person', versions: [{ terms, hash }], approval: { hash } },
  project: { hash, terms, revision: 1, inputs: [{ title: 'Sample drawings', status: 'requested', due: Date.now() }] },
};
const db = { collection: () => ({ findOne: async () => client, find: () => ({ sort: () => [client] }) }) };
const leadDb = { collection: () => ({ findOne: async () => lead }) };
const panels = portalOverview({
  documents: [{ title: 'Drawing register' }], tickets: [], milestones: [{ title: 'Demo reviewed' }],
  inputs: [{ title: 'Sample issue sheet' }],
});
const pages = [
  ownerScreen('crm', 200, 'Owner sign-in', 'start'),
  screen('portal', 200, 'Test access only', 'start'),
  screen('portal', 200, '<h2>North Quay Studio</h2>' + panels, 'logout', true),
  dashboard(sample),
  await projectRoute({ method: 'GET' }, id, db, 'owner'),
  await businessReport(db),
  await briefRoute({ method: 'GET' }, id, leadDb, 'owner'),
  await quoteRoute({ method: 'GET' }, id, leadDb, 'owner'),
];
client.project.ready = { at: Date.now() };
pages.push(await projectRoute({ method: 'GET' }, id, db, 'owner'));
client.project.finalAccepted = { build: 'v1' };
client.project.handover = { at: Date.now(), training: 'Getting started', support: 'Owner' };
client.project.reviewDue = Date.now();
client.project.tickets = [{ tag: 'Question', title: 'Sample', status: 'open', ref: 'T1', due: Date.now() }];
pages.push(await projectRoute({ method: 'GET' }, id, db, 'owner'));
pages.push(await businessReport(db));
pages.push(screen('portal', 200, welcome({
  PORTAL_CONNECTION_GOOGLE: 'google-work', PORTAL_CONNECTION_MICROSOFT: 'entra',
  PORTAL_CONNECTION_REGISTER: 'invited',
})));
pages.push(screen('portal', 200, clientPanel({
  documents: [], tickets: [], milestones: [], inputs: [], version: hash,
  requests: [{ title: 'Drawing register', requested: true, status: 'requested' }], messages: [],
}), 'logout', true));
Object.assign(process.env, {
  VERCEL_ENV: 'production', PORTAL_LIVE: 'enabled', PORTAL_TEST_SIGNIN: 'disabled',
  PORTAL_TEST_PIN: '', PORTAL_CEDAR_PIN: '', PORTAL_MAIL: 'enabled', CRM_MAILGUN_KEY: 'offline',
});
client.project.member = { id: 'primary', email: lead.email, hash };
client.project.readers = [{ id: 'second', email: 'reader@example.invalid', hash }];
const fixtures = {
  collection: () => ({ findOne: async () => client, find: () => ({ sort: () => ({ limit: () => ({ toArray: async () => [] }) }) }) }),
};
pages.push(await projectRoute({ method: 'GET' }, id, fixtures, 'owner'));
const html = await Promise.all(pages.map((page) => page.text()));
const browser = await chromium.launch({ channel: 'chrome' });

try {
  for (const width of [1280, 360]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, offline: true });
    page.setDefaultTimeout(4000);

    for (const [index, content] of html.entries()) {
      await page.setContent(content);
      if (process.env.CRM_UI_SCREENSHOTS === 'yes' && width === 1280 && [2, 3, 6].includes(index)) {
        await page.screenshot({ path: 'test-results/workspace-' + index + '.png' });
      }
      assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1);
      const failures = await page.evaluate(() => {
        const errors = [];

        if (document.documentElement.scrollWidth > innerWidth) {
          errors.push('Horizontal overflow');
        }

        for (const link of document.querySelectorAll('a[href^="#"]')) {
          if (document.querySelectorAll(link.hash).length !== 1) {
            errors.push(link.hash);
          }
        }

        for (const button of document.querySelectorAll('button')) {
          if (!button.textContent.trim() || button.form?.method !== 'post') {
            errors.push(button.outerHTML);
          }
        }

        for (const input of document.querySelectorAll('input:not([type=hidden]),select,textarea')) {
          if (!input.labels.length) {
            errors.push(input.outerHTML);
          }
        }

        return errors;
      });
      assert.deepEqual(failures, [], 'Page ' + index + ' at ' + width + 'px: ' + failures.join(', '));
    }

    await page.setContent(html[3]);
    await page.getByText('Contact and activity').click();
    assert.ok(await page.getByText(lead.email, { exact: true }).first().isVisible());
    await page.setContent(html[4]);
    await page.getByLabel('Client-facing update').fill('Drawings received');
    assert.equal(await page.getByRole('button', { name: 'Add to private preview' }).count(), 1);
    await page.setContent(html[8]);
    await page.getByText('Plan delivery from the signed offer').click();
    await page.getByLabel('Estimated hours').fill('20');
    assert.ok(await page.getByRole('button', { name: 'Add delivery plan' }).isVisible());
    await page.setContent(html[9]);
    await page.getByText('Review response draft').click();
    assert.ok(await page.getByText(/Thanks for getting in touch/).isVisible());
    await page.setContent(html[10]);
    assert.ok(await page.getByRole('heading', { name: 'Support queue · 1' }).isVisible());
    await page.setContent(html[1]);
    await page.getByText('Can’t use your passkey?').press('Enter');
    assert.ok(await page.getByRole('link', { name: 'Email William for help' }).isVisible());
    await page.setContent(html[11]);
    await page.getByText('Activate your invitation').press('Enter');
    await page.getByLabel('Invitation code').fill('x'.repeat(22));
    assert.ok(await page.getByRole('button', { name: 'Create a passkey on this device' }).isVisible());
    await page.setContent(html[13]);
    await page.getByText('Preview this contact’s portal').first().click();
    assert.ok(await page.getByRole('button', { name: 'Submit for review' }).first().isDisabled());
    await page.close();
  }

  console.log('CRM and portal interface checks passed at 360px and 1280px.');
} finally {
  await browser.close();
}
