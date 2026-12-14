import { expect, test } from '@playwright/test';

const path = '/services/technical-detail-search';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.route('https://www.googletagmanager.com/**', (route) => route.fulfill({ body: '' }));
  await page.route('**/_vercel/insights/**', (route) => route.fulfill({ body: '' }));
});

test('keyboard search, empty results and reset work without consent or uploads', async ({ page }) => {
  await page.goto(path + '#demo');
  const query = page.getByLabel('Which detail do you remember?');
  await query.fill('unlisted');
  await query.press('Enter');
  await expect(page.getByText(/No matching drawings/)).toBeVisible();
  await query.fill('roof');
  await query.press('Enter');
  await expect(page.getByText(/3 matching drawings/)).toBeVisible();
  const result = page.getByRole('button', { name: /A-502/ });
  await result.press('Enter');
  await expect(page.getByText(/A-502-Rev-C.pdf/).first()).toBeVisible();
  await expect(page.locator('#demo input[type=file]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(query).toHaveValue('');
  await expect(result).toHaveCount(0);
  expect(await page.evaluate(() => Boolean(window.gtag || sessionStorage.getItem('drawing-search-entry')))).toBe(false);
});

test('opted-in demo, calculator and booking events contain only approved categories', async ({ page }) => {
  await page.goto(path + '?utm_campaign=drawing-demo');
  await page.getByText('Allow analytics').click();
  await page.getByRole('button', { name: 'Hipped bay window' }).click();
  await page.getByRole('button', { name: /A-314/ }).click();
  await page.getByRole('button', { name: 'Calculate capacity' }).click();
  await expect(page.getByText('767 hours')).toBeVisible();
  await expect(page.getByText(/£34,500/)).toBeVisible();
  const people = page.getByLabel('People searching');
  await people.fill('0');
  await page.getByRole('button', { name: 'Calculate capacity' }).click();
  await expect(page.getByText('0 hours', { exact: true })).toBeVisible();
  await people.fill('-1');
  expect(await people.evaluate((input) => input.validity.valid)).toBe(false);
  const link = page.getByRole('link', { name: 'Discuss your estimate with William' });
  await expect(link).toHaveAttribute('href', '/book/detail');
  await link.evaluate((element) => {
    element.addEventListener('click', (event) => event.preventDefault());
    element.click();
  });

  const events = await page.evaluate(() => window.dataLayer.filter((row) => row[0] === 'event').map((row) => [row[1], row[2]]));
  expect(events.map(([name]) => name)).toEqual(['demo_started', 'demo_completed', 'calculator_completed', 'calculator_completed', 'booking_clicked']);

  for (const [, params] of events) {
    expect(params).toEqual({ service: 'detail', entry_page: path, entry_campaign: 'drawing-demo' });
  }
});

test('self-hosted walkthrough waits for play and has English captions and a transcript', async ({ page }) => {
  const media = [];
  page.on('request', (request) => {
    if (request.url().includes('.webm')) {
      media.push(request.url());
    }
  });

  await page.goto(path);
  expect(media).toEqual([]);
  const video = page.locator('video');
  await video.evaluate((element) => element.play());
  await expect.poll(() => video.evaluate((element) => element.duration)).toBeCloseTo(60, 0);
  await expect.poll(() => video.evaluate((element) => element.textTracks[0].cues?.length)).toBe(12);
  await page.getByText(/Read transcript/).click();
  await expect(page.getByText(/00:50/)).toBeVisible();
});
