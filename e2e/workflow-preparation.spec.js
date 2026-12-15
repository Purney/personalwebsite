import { expect, test } from '@playwright/test';

test.skip(process.env.BOOKING_SANDBOX !== 'true', 'Requires the local booking sandbox');

for (const kind of ['audit', 'general']) {
  test(kind + ' guests can prioritise work, return privately and submit once', async ({ page }) => {
    test.setTimeout(90000);
    const audit = kind === 'audit';
    const list = audit ? 'Practice priorities' : 'Your workflow';
    const first = audit ? 'Checking revisions' : 'Email arrives';
    const second = audit ? 'Issuing drawing sets' : 'Update CRM';
    const button = (name) => page.getByRole('button', { name, exact: true });

    await page.goto('http://localhost:3000/book/' + kind);
    await expect(page.getByText(/Local test only/)).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: /^\d\d:\d\d$/ }).first().click();
    await page.getByLabel('Your name').fill('Example Guest');
    await page.getByLabel('Work email').fill('test@example.com');
    await page.locator('input[name="topic"]').fill('Example task');
    await button('Confirm booking').click();
    await expect(page.getByText('Your call is confirmed')).toBeVisible();
    await expect(page.getByText(list, { exact: true }).first()).toBeAttached();
    await button('Skip for now').click();
    await page.getByRole('link', { name: 'Manage test booking' }).click();
    await page.getByText(audit ? /Show me where your team/ : /Show me how a task/).click();
    const destination = page.getByRole('group', { name: list, exact: true }).filter({ has: page.locator('ol') }).last();
    await button(first).dragTo(destination);
    await expect(destination.locator('li')).toHaveCount(1);
    await button(second).press('Enter');
    await button('Move ' + second + ' up').click();

    if (audit) {
      await expect(button(first)).toBeDisabled();
      await expect(page.getByText('First priority · ' + second)).toBeVisible();
    } else {
      await button(first).click();
      await expect(destination.locator('li')).toHaveCount(3);
      await button('Remove ' + first).last().click();
      await button('Move ' + first + ' up').click();
    }

    await page.setViewportSize({ width: 320, height: 740 });
    const custom = page.getByLabel(audit ? 'Another challenge' : 'Another step');
    await custom.fill('Check example');
    await custom.press('Enter');
    await page.getByLabel('Excel', { exact: true }).check();
    await page.getByText(/Add context/).click();
    await page.getByLabel(audit ? /How many people/ : /Which industry/).selectOption(audit ? '10–24' : 'Retail');
    await page.getByLabel(audit ? /Team hours/ : /Staff minutes/).fill('10');
    await page.getByLabel(/you’d like to recover/).fill('12');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    const submit = button(audit ? 'Personalise my consultation' : 'Personalise my call');
    await submit.click();
    await expect(page.getByText(/cannot exceed/)).toBeVisible();
    await page.getByLabel(/you’d like to recover/).fill('3');
    const submission = page.waitForRequest((request) => request.url().endsWith('/api/booking') && request.postDataJSON().action === 'prepare');
    await submit.click();
    const { answers } = (await submission).postDataJSON();
    expect(answers.kind).toBe(kind);
    expect(answers.tools).toEqual(['Excel']);
    expect(answers.steps).toEqual(audit ? [second, first, 'Check example'] : [first, second, 'Check example']);
    await expect(page.getByText(/Test answers accepted/)).toBeVisible();
    await button('Cancel call').click();
    await button('Confirm cancellation').click();
    await expect(page.getByText('Appointment cancelled')).toBeVisible();
  });
}
