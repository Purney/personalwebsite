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
  await page.getByRole('link', { name: 'Manage test booking' }).click();
  await page.getByRole('button', { name: 'Change time' }).click();
  await times.first().click();
  await page.getByRole('button', { name: 'Confirm new time' }).click();
  await page.getByRole('button', { name: 'Manage test booking' }).click();
  await page.getByRole('button', { name: 'Cancel call' }).click();
  await page.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(page.getByText('Appointment cancelled')).toBeVisible();
});
