import { expect, test } from '@playwright/test';

test.skip(process.env.NEXT_PUBLIC_NATIVE_BOOKING === 'true', 'Calendly fallback build only');

test.beforeEach(async ({ page }) => {
  await page.route('https://www.googletagmanager.com/**', (route) => route.fulfill({ body: '' }));
  await page.route('**/_vercel/insights/**', (route) => route.fulfill({ body: '' }));
  await page.route('https://assets.calendly.com/**', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `window.Calendly = {
      initInlineWidget({ url, parentElement }) {
        const frame = document.createElement('iframe');
        frame.src = url;
        parentElement.appendChild(frame);
      }
    };`,
  }));
  await page.route('https://calendly.com/**', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<button>Confirm</button>',
  }));
});

test('booking links and enquiry alternatives match the intended service', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });

  for (const [path, kind] of [
    ['/', 'general'],
    ['/services/architecture-ai-automation-audit', 'audit'],
    ['/services/technical-detail-search', 'detail'],
  ]) {
    await page.goto(path);
    await expect(page.locator('main a[href="/book/' + kind + '"]').first()).toBeVisible();
    await page.goto('/book/' + kind);
    await expect(page.locator('main h1')).toBeVisible();

    if (await page.locator('form').count()) {
      await expect(page.locator('main a[href*="/book/"]')).toHaveCount(0);

      if (kind === 'audit') {
        await expect(page.locator('#service')).toHaveValue('Architecture AI & Automation Audit');
      }
    } else {
      await expect(page.frameLocator('iframe').getByText('Confirm')).toBeVisible();
    }

    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390);
  }
});

test('only opted-in verified widget messages count once and withdrawal persists', async ({ page }) => {
  const requests = [];
  page.on('request', (request) => {
    if (/googletagmanager|_vercel\/insights/.test(request.url())) {
      requests.push(request.url());
    }
  });

  await page.goto('/book/detail');
  await page.getByText('Decline analytics').click();
  await expect(page.getByText('Analytics settings')).toBeVisible();
  expect(requests).toEqual([]);

  await page.getByText('Analytics settings').click();
  await page.getByText('Allow analytics').click();
  await expect.poll(() => requests.length).toBeGreaterThan(0);
  await expect(page.frameLocator('iframe').getByText('Confirm')).toBeVisible();

  const counts = await page.evaluate(() => {
    const frame = document.querySelector('iframe').contentWindow;
    const data = {
      event: 'calendly.event_scheduled',
      payload: { invitee: { uri: 'test-private-id' } },
    };
    const events = () => window.dataLayer.filter((args) => args[1] === 'booking_confirmed');
    const send = (origin, source) => {
      window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
    };

    send('https://example.org', frame);
    send('https://calendly.com', window);
    const before = events().length;

    send('https://calendly.com', frame);
    send('https://calendly.com', frame);

    return [before, events().length, events()[0]?.[2]];
  });

  expect(counts).toEqual([0, 1, { service: 'detail' }]);
  await page.getByText('Analytics settings').click();
  await Promise.all([
    page.waitForEvent('load'),
    page.getByText('Decline analytics').click(),
  ]);
  await expect(page.getByText('Analytics settings')).toBeVisible();
  expect(await page.evaluate(() => Boolean(window.gtag))).toBe(false);
});
