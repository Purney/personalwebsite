import { expect, test } from '@playwright/test';

test.skip(process.env.NEXT_PUBLIC_NATIVE_BOOKING !== 'true', 'Requires a native-enabled build');

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('https://www.googletagmanager.com/**', (route) => route.fulfill({ body: '' }));
  await page.route('**/_vercel/insights/**', (route) => route.fulfill({ body: '' }));
  await page.route('https://www.google.com/recaptcha/api.js*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `window.grecaptcha = {
      render(element, options) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Test verification';
        button.onclick = () => options.callback('mock');
        element.appendChild(button);
        return 1;
      }
    };
    document.currentScript.addEventListener('load', () => window.onloadcallback());`,
  }));

  const start = Date.UTC(2030, 5, 4, 10);
  await page.route('**/api/booking', (route) => {
    const data = route.request().postDataJSON();

    if (data.action === 'inspect') {
      return route.fulfill({ json: { kind: 'audit', start } });
    }

    if (data.action === 'slots' || (data.action === 'move' && !data.start)) {
      return route.fulfill({ json: { slots: [start + 3600000, start + 86400000] } });
    }

    return route.fulfill({ json: { status: data.action === 'cancel' ? 'cancelled' : 'confirmed' } });
  });
});

test('new mobile booking records only one consented confirmation without guest data', async ({ page }) => {
  await page.goto('/book/detail');
  await page.getByText('Allow analytics').click();
  await page.getByRole('combobox').selectOption('UTC');
  await page.getByRole('button', { name: '11:00' }).click();
  await page.getByLabel('Your name').fill('Test User');
  await page.getByLabel('Work email').fill('test@example.com');
  await page.getByLabel(/find details/).fill('Filing');
  const confirm = page.getByRole('button', { name: 'Confirm booking' });
  await expect(confirm).toBeDisabled();
  await page.getByText('Test verification').click();
  await confirm.click();
  await expect(page.getByText('Your call is confirmed')).toBeVisible();
  const tracked = await page.evaluate(() => window.dataLayer.filter((item) => item[1] === 'booking_confirmed').map((item) => item[2]));

  expect(tracked).toEqual([{ service: 'detail' }]);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390);
});

test('private management requires explicit changes and never loads analytics', async ({ page }) => {
  await page.goto('/manage#example');
  await page.getByText('Change time').click();
  await page.getByRole('combobox').selectOption('UTC');
  await page.getByRole('button', { name: '11:00' }).click();
  await page.getByRole('button', { name: 'Confirm new time' }).click();
  await expect(page.getByText('Your call is confirmed')).toBeVisible();
  await expect(page).toHaveURL(/\/manage$/);
  await expect(page.getByText('Allow analytics')).toHaveCount(0);
});

test('cancellation can be abandoned before explicit confirmation', async ({ page }) => {
  await page.goto('/manage#example');
  await page.getByText('Cancel call').click();
  await page.getByText('Keep appointment').click();
  await page.getByText('Cancel call').click();
  await page.getByText('Confirm cancellation').click();
  await expect(page.getByText('Appointment cancelled')).toBeVisible();
});
