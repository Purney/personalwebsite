import { expect, test } from '@playwright/test';

test.skip(process.env.BOOKING_SANDBOX !== 'true', 'Requires the local development sandbox');
test.use({ baseURL: 'http://localhost:3000' });

test('all local booking pages show times and support a simulated appointment', async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 390, height: 844 });

  const times = page.getByRole('button', { name: /^\d\d:\d\d$/ });

  for (const kind of ['audit', 'general', 'detail']) {
    await page.goto('/book/' + kind);
    await expect(page.getByText(/Local test only/)).toBeVisible({ timeout: 15000 });
    await expect(times.first()).toBeVisible();
  }

  await times.first().click();
  await page.getByLabel('Your name').fill('Test Guest');
  await page.getByLabel('Work email').fill('test@example.com');
  await page.getByLabel(/find details/).fill('Example');
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByText('Your call is confirmed')).toBeVisible();
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(page.getByText(/Which folders/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await page.getByRole('link', { name: 'Manage test booking' }).click();
  await page.getByText(/Show me how you organise drawings/).click();
  await page.getByRole('button', { name: 'Personalise my demo' }).click();
  await expect(page.getByText(/Answer at least one question/)).toBeVisible();
  await page.getByRole('button', { name: 'Project name', exact: true }).press('Enter');
  await page.getByLabel('Custom label').fill('Details');
  await page.getByLabel('Custom label').press('Enter');
  await page.getByRole('group', { name: 'File name order' }).getByRole('button', { name: 'File name' }).click();
  await page.getByRole('button', { name: 'Drawing number', exact: true }).click();
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.getByRole('button', { name: 'Drawing name', exact: true }).dragTo(page.getByRole('group', { name: 'File name order' }), {
    targetPosition: { x: 20, y: 12 },
  });
  await expect(page.getByText('Example path · Project name / Details / Drawing number - Drawing name')).toBeVisible();
  await expect(page.getByText('Projects / Orchard House / Details / A-502 - Roof eaves.pdf', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Move Drawing name earlier' }).click();
  await expect(page.getByText('Projects / Orchard House / Details / Roof eaves - A-502.pdf', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Remove Drawing number' }).click();
  const sources = page.getByRole('group', { name: 'Sources for Details' });
  await page.getByRole('button', { name: 'Issue sheet', exact: true }).dragTo(sources);
  await page.getByRole('button', { name: 'Other', exact: true }).click();
  await sources.getByLabel('Other source for Details').fill('Job database');
  await page.getByRole('button', { name: 'Move Details earlier' }).click();
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(page.getByText('Example path · Details / Project name / Drawing name')).toBeVisible();
  await expect(page.getByText('Projects / Details / Orchard House / Roof eaves.pdf', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('button', { name: /^Nowhere/ }).click();
  await page.getByRole('button', { name: 'Issue sheet', exact: true }).click();
  await expect(page.getByRole('button', { name: /Remove Nowhere/ })).toHaveCount(0);
  await page.getByLabel(/Where are most of your drawings/).selectOption('Shared drive or server');
  await page.getByText(/Add file types/).click();
  await page.getByLabel(/What type of file/).selectOption('Native CAD or BIM file');
  await expect(page.getByText('P:\\Details\\Orchard House\\Roof eaves.dwg', { exact: true })).toBeVisible();
  await page.getByLabel(/Searches per week/).fill('20');
  const submission = page.waitForRequest((request) => request.url().endsWith('/api/booking') && request.postDataJSON().action === 'prepare');
  await page.getByRole('button', { name: 'Personalise my demo' }).click();
  const { answers } = (await submission).postDataJSON();
  expect(answers.sources[0]).toEqual({ field: 'Details', locations: ['Issue sheet', 'Other'], other: 'Job database' });
  expect(answers.descriptions).toEqual(['Issue sheet']);
  await expect(page.getByText(/Test answers accepted/)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Change time' }).click();
  await times.first().click();
  await page.getByRole('button', { name: 'Confirm new time' }).click();
  await page.getByRole('button', { name: 'Manage test booking' }).click();
  await expect(page.getByText(/Show me how you organise drawings/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel call' }).click();
  await page.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(page.getByText('Appointment cancelled')).toBeVisible();
});

test('touch drag builds a personalised demo with just one example', async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  const session = await page.context().newCDPSession(page);
  let answers;

  await page.route('**/api/booking', (route) => {
    const data = route.request().postDataJSON();

    if (data.action === 'prepare') {
      answers = data.answers;

      return route.fulfill({ json: { status: 'sent' } });
    }

    return route.fulfill({ json: { kind: 'detail', start: Date.now() + 86400000, preparationToken: 'test' } });
  });

  try {
    await page.goto('http://localhost:3000/manage#test');
    await page.getByText(/Show me how you organise drawings/).tap();
    await expect(page.getByText(/Even one example/)).toBeVisible();
    const label = page.getByRole('button', { name: 'Drawing name', exact: true });
    const box = page.getByRole('group', { name: 'File name order' });
    await label.evaluate((element) => window.scrollBy({ top: element.getBoundingClientRect().top - 140, behavior: 'instant' }));

    const from = await label.boundingBox();
    const to = await box.boundingBox();
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x: from.x + 15, y: from.y + 20 }],
    });
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: to.x + 25, y: to.y + 35 }],
    });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(box.getByText('Drawing name', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Issue sheet', exact: true }).tap();
    await expect(page.getByRole('button', { name: 'Remove Issue sheet from Drawing name' })).toBeVisible();
    await page.getByRole('button', { name: 'Personalise my demo' }).tap();
    await expect(page.getByText(/Thanks. I’ll use your answers/)).toBeVisible();
    expect(answers.file).toEqual(['Drawing name']);
    expect(answers.folders).toEqual([]);
    expect(answers.sources[0].locations).toEqual(['Issue sheet']);
  } finally {
    await page.close();
  }
});
