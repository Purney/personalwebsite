import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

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
    await tab.getByText('144 hours · £6,480').waitFor();
    assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

    await tab.getByText('Change recommendation').click();
    await tab.getByLabel('Starting point').selectOption('audit');
    await tab.getByLabel('Reason for change').fill('Example requires a wider review');
    await click('Save decision');
    await tab.getByText('Your choice').waitFor();
    await click('Update answers');
    await tab.getByText(/£4,500 implementation/).waitFor();
    await click('Move one day later');
    await tab.getByText(/18 Dec 2026/).waitFor();
    await click('Cancel call');
    await tab.getByText('Call cancelled').waitFor();
    await click('Restart example');

    await tab.getByRole('link', { name: 'Jo Grey' }).click();
    await tab.getByText('Turnover unknown').waitFor();
    await tab.getByText(/<script>/).waitFor();
    assert.equal(await tab.locator('script').count(), 0);
    assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await tab.getByRole('link', { name: 'Sam Reed' }).click();
    await tab.getByText(/Draft ready/).waitFor();
    console.log('Browser checks passed at', width);
  }

  assert.deepEqual(external, []);
} finally {
  await browser.close();
}
