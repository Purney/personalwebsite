import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { researchPage } from '../apps/crm/app/research.js';
import { pipelineExamples } from '../apps/crm/preview/pipeline.js';
import { pipelineView, pipelineStyles } from '../apps/crm/app/pipeline/view.js';
import { ownerPage } from '../apps/crm/app/dashboard.js';

const browser = await chromium.launch({ channel: 'chrome' });
const origin = 'http://127.0.0.1:4317';

try {
  const tab = await browser.newPage();
  tab.setDefaultTimeout(7000);
  tab.on('response', (response) => {
    if (response.status() >= 400) {
      console.log('Unexpected response', response.status(), response.request().method(), response.request().headers().origin);
    }
  });
  const external = [];
  await tab.route('**/*', (route) => {
    if (new URL(route.request().url()).origin !== origin) {
      external.push(true);
      return route.abort();
    }

    return route.continue();
  });

  const click = async (name) => {
    await Promise.all([
      tab.waitForEvent('load'),
      tab.getByRole('button', { name, exact: true }).click(),
    ]);
  };

  for (const width of [1280, 360]) {
    await tab.setViewportSize({ width, height: 850 });
    await tab.goto(origin);
    await tab.getByText('147.2 hours · £6,624').waitFor();
    await tab.getByRole('heading', { name: 'Pricing · Technical Document Search' }).waitFor();
    assert.match(await tab.locator('.pricing').innerText(), /£2,750/);
    await tab.getByText(/Saved OpenAI result/).waitFor();
    await click('Preview 24-hour reminder');
    await tab.getByText(/Draft ready/).waitFor();
    const summary = await tab.locator('.reminder').innerText();
    assert.match(summary, /North Quay Studio/);
    assert.match(summary, /Compare one issue sheet entry/);
    assert.doesNotMatch(summary, /Asha Bell|£|Both partners/);
    await tab.getByText('Review fictional sources').click();
    await tab.getByText('Company website', { exact: true }).waitFor();
    await tab.getByText('Turnover unknown').waitFor();
    await tab.getByText('Public role · Associate architect').waitFor();
    assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

    await tab.getByText('Change recommendation').click();
    await tab.getByLabel('Starting point').selectOption('audit');
    await tab.getByLabel('Reason for change').fill('Example requires a wider review');
    await click('Save decision');
    await tab.getByText('Your choice').waitFor();
    await tab.getByRole('heading', { name: 'Pricing · Essential Audit' }).waitFor();
    assert.doesNotMatch(await tab.locator('.pricing').innerText(), /Monthly minimum/);
    await tab.getByText('Edit research and corrections').click();
    await tab.getByLabel('Private research notes').fill('Ask about the archive pilot');
    await tab.getByLabel('Tools in use').fill('Owner reviewed tool');
    await tab.getByLabel('Primary need').selectOption('priorities');
    await tab.getByLabel('Audit scope, if relevant').selectOption('discovery-sprint');
    assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await click('Save research');
    await tab.getByRole('heading', { name: 'Architecture automation audit' }).waitFor();
    await tab.getByRole('heading', { name: 'Pricing · Discovery Sprint' }).waitFor();
    assert.match(await tab.locator('.price-list').innerText(), /£4,595/);
    await tab.getByText('Check these differences on the call').waitFor();
    await tab.getByText('Original questionnaire choices').click();
    await tab.getByText('SharePoint or OneDrive', { exact: true }).waitFor();
    await tab.getByText('Edit research and corrections').click();
    await tab.getByLabel('Primary need').selectOption('');
    await click('Save research');
    await tab.getByRole('heading', { name: 'Technical document search', exact: true }).waitFor();
    await click('Update answers');
    await tab.getByText(/Local rules/).waitFor();
    await click('Preview 24-hour reminder');
    await tab.getByText(/£3,000–£4,999/).first().waitFor();
    await click('Move one day later');
    await tab.getByText('Scheduled in this simulation').waitFor();
    assert.equal(await tab.getByText(/Draft ready/).count(), 0);
    await tab.getByText(/18 Dec 2026/).waitFor();
    await tab.getByText('Ask about the archive pilot', { exact: true }).first().waitFor();
    await tab.getByText(/Owner reviewed tool/).first().waitFor();
    await click('Cancel call');
    await tab.getByText('Call cancelled').waitFor();
    await click('Restart example');

    await tab.getByRole('link', { name: 'Jo Grey' }).click();
    await tab.getByRole('heading', { name: 'Discovery first' }).waitFor();
    assert.doesNotMatch(await tab.locator('.pricing').innerText(), /£/);
    await tab.getByText('Turnover unknown').waitFor();
    await tab.getByText(/<script>/).first().waitFor();
    assert.equal(await tab.locator('script').count(), 0);
    assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await tab.getByRole('link', { name: 'Sam Reed' }).click();
    await tab.getByText(/Draft ready/).waitFor();
    await tab.getByRole('link', { name: 'Ellis Shaw' }).click();
    await tab.getByRole('heading', { name: 'Pricing · Workflow Automation' }).waitFor();
    assert.match(await tab.locator('.price-list').innerText(), /£5,000/);
    await tab.getByText(/£1,500 above the recorded limit/).waitFor();
    await click('Preview 24-hour reminder');
    assert.doesNotMatch(await tab.locator('.reminder').innerText(), /£/);
    await click('Reset');

    await tab.getByRole('link', { name: 'View sales pipeline' }).click();
    await tab.getByRole('heading', { name: 'Sales pipeline' }).waitFor();
    await click('Reset all examples');
    await tab.getByRole('navigation').getByRole('link', { name: /Asha Bell/ }).click();
    await click('Confirm no-show');
    await tab.getByText(/Awaiting your approval/).waitFor();
    assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await click('Approve draft only');
    await tab.getByText(/Approved · delivery disabled/).waitFor();
    await click('Simulate verified reply');
    await click('Replay same reply');
    assert.equal(await tab.locator('.timeline').getByText(/Verified reply linked/).count(), 1);
    await click('Book another call');
    assert.equal(await tab.getByRole('button', { name: 'Confirm no-show' }).count(), 0);
    await click('Advance 7 days');
    await click('Confirm attendance');
    await click('Mark qualified');
    await click('Mark proposed');
    await click('Mark won');
    await tab.locator('.panels').getByText('Won', { exact: true }).waitFor();
    await click('Reset all examples');

    await tab.getByRole('link', { name: 'Review fictional meetings' }).click();
    await click('Import fictional calls');
    await tab.getByText('10 of 10 imported').waitFor();
    await tab.getByText(/Saved OpenAI analysis/).waitFor();
    await click('Exclude 05:15');
    await click('Restore 05:15');
    await click('Approve notes');
    await tab.getByText(/Quote draft · Technical Document Search/).waitFor();
    await click('Complete task 1');
    await tab.getByText(/Completed ·/).waitFor();
    await tab.getByRole('link', { name: /North Quay Studio · booked/ }).click();
    await click('Confirm attendance');
    await tab.getByRole('link', { name: 'Review fictional meetings' }).click();
    await click('Approve message only');
    await tab.getByText(/Approved for rehearsal/).waitFor();
    await click('Confirm follow-up in 2 days');
    assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await tab.getByRole('link', { name: /Ellis Shaw/ }).click();
    await click('Approve notes');
    await click('Confirm won');
    await tab.getByText(/Confirmed · Won/).waitFor();
    await tab.getByRole('link', { name: /Jo Grey/ }).click();
    await click('Keep unlinked');
    await click('Reverse latest batch');
    await tab.getByText('3 of 10 imported').waitFor();
    await tab.getByRole('link', { name: /Sales pipeline/ }).click();
    await click('Reset all examples');

    const hosted = ownerPage(pipelineView(pipelineExamples(), 'demo-audit'), pipelineStyles);
    await tab.setContent(await hosted.text());
    await tab.getByText(/Awaiting your approval/).waitFor();
    assert.equal(await tab.getByRole('button').count(), 1);
    assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

    // Exercise the read-only server-rendered markup without contacting Vercel.
    for (const id of ['detail', 'audit', 'general', 'unknown']) {
      const result = await researchPage('demo-' + id);
      await tab.setContent(await result.text());
      await tab.getByText('Fictional call · Read only').waitFor();
      assert.doesNotMatch(await tab.locator('.reminder').innerText(), /£/);
      if (id === 'general') {
        assert.match(await tab.locator('.pricing').innerText(), /£9,200/);
      }

      assert.equal(await tab.getByRole('button').count(), 1);
      const attendees = tab.getByRole('navigation', { name: 'Fictional attendees' });
      const owner = tab.getByRole('navigation', { name: 'Owner navigation' });
      assert.equal(await attendees.getByRole('link').count(), 4);
      assert.equal(await owner.getByRole('link').count(), 4);
      assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }

    console.log('Browser checks passed at', width);
  }

  assert.deepEqual(external, []);
} finally {
  await browser.close();
}
