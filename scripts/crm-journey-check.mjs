import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ channel: 'chrome' });
const origin = 'http://127.0.0.1:4317';
const external = [];
const errors = [];

try {
  for (const width of [1280, 360]) {
    const page = await browser.newPage({ viewport: { width, height: 840 } });
    page.setDefaultTimeout(7500);
    await page.route('**/*', (route) => {
      if (new URL(route.request().url()).origin !== origin) {
        external.push(true);
        return route.abort();
      }

      return route.continue();
    });
    page.on('response', (response) => {
      if (response.status() >= 400) {
        errors.push(response.status());
      }
    });

    async function click(name, inputs = {}) {
      const button = page.getByRole('button', { name, exact: true });
      const form = button.locator('..');

      for (const [key, value] of Object.entries(inputs)) {
        await form.locator('input[name="' + key + '"]').fill(value);
      }

      await Promise.all([page.waitForEvent('load'), button.click()]);
      assert.deepEqual(errors, []);
    }

    async function expand(text) {
      await page.locator('summary').filter({ hasText: text }).first().click();
    }

    async function fits() {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }

    await page.goto(origin + '/pipeline/demo-detail');
    await click('Reset all examples');
    await click('Confirm attendance');
    await page.goto(origin + '/pipeline/demo-call-1');
    await click('Import fictional calls');
    await click('Approve notes');
    await click('Confirm follow-up in 2 days');
    await click('Create draft');
    await click('Approve exact version');
    await click('Simulate client signature');
    await click('Approve deposit invoice');
    await click('Simulate settlement · deposit');
    await click('Approve fictional invitation');
    await click('Simulate verified work email, passkey and recovery');
    await click('Simulate restricted folder check');
    await fits();

    for (const input of ['Issue sheet', 'Drawing register', 'Sample PDFs', 'Title blocks', 'Folder pattern', 'Revision rules', 'Permissions', 'Search terms']) {
      await click('Record receipt · ' + input);
      await click('Approve · ' + input);
    }

    await click('Confirm access, scope and readiness');
    await expand('Hosting ·');
    await click('Record deployment', { version: '1.0' });

    for (const version of [1, 2]) {
      await click('Save demo version', { demo: 'example-' + version, notes: 'Passed' });
      await click('Publish milestone title only');
      await click('Simulate client approval of version ' + version);
    }

    await click('Confirm final acceptance');
    await click('Approve balance invoice · £1,375.00');
    await click('Simulate settlement · balance');
    await click('Record setup and training', { training: 'Test handover' });
    await click('Simulate client consent · £350.00 monthly');
    await click('Confirm handover and start fictional subscription');
    await click('Simulate settlement · month 1');
    await click('Simulate incoming email');
    await click('Approve ticket 1');
    await click('Reserve processing time', { minutes: '85', ref: 'A' });
    await page.getByText(/35 of 120 minutes left/).waitFor();
    await page.getByText(/Net collected/).getByText('£3,100.00').waitFor();
    await fits();
    await click('Record one month’s notice');
    await click('Simulate Stripe cancellation scheduled');
    await click('Confirm client export', { ref: 'Test only' });
    await click('Advance rehearsal 31 days');
    await click('Confirm service ended');
    await page.getByText('Support · documents').waitFor();
    await click('Advance rehearsal 31 days');
    await click('Advance rehearsal 31 days');
    await click('Confirm session and file grant revocation');
    await page.getByText('Support · closed').waitFor();
    await page.close();
    console.log('Fictional journey passed at', width);
  }

  assert.deepEqual(external, []);
} finally {
  await browser.close();
}
