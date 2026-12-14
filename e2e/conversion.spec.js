import { expect, test } from '@playwright/test';

const hub = '/industries/architecture';
const audit = '/services/architecture-ai-automation-audit';
const detail = '/services/technical-detail-search';

test.use({ reducedMotion: 'reduce' });

test('visitors can choose drawing search, architecture or general automation immediately', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByText('Allow analytics')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  const primary = page.locator('#intro a[href="/book/detail"]');
  const architecture = page.locator('#intro a[href="' + hub + '"]');

  await expect(primary).toBeInViewport({ ratio: 1 });
  await expect(architecture).toBeInViewport({ ratio: 1 });
  await expect(page.locator('main a[href="/book/general"]')).toBeVisible();
  await architecture.click();
  await expect(page).toHaveURL(new RegExp(hub + '$'));
  await expect(page.locator('main a[href="/book/detail"]').first()).toBeVisible();
  await expect(page.locator('main a[href="/book/audit"]')).toBeVisible();
  await expect(page.locator('main a[href="' + audit + '#compare"]')).toBeVisible();
  await expect(page.locator('main a[href="' + detail + '#demo"]')).toBeVisible();
  await expect(page.locator('main')).not.toContainText('£');
});

test('mobile navigation supports Escape, focus return and an in-header booking link', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  const menu = page.getByRole('button', { name: 'Toggle menu' });
  const dialog = page.getByRole('dialog', { name: 'Mobile navigation' });
  const book = page.locator('header nav > a[href="/book/detail"]');

  await expect(book).toBeHidden();
  await menu.press('Enter');
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(dialog.getByRole('button', { name: 'Close menu' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByText('Book a call')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Close menu' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(menu).toBeFocused();
  await page.locator('#services').scrollIntoViewIfNeeded();
  await expect(book).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await menu.click();
  await dialog.getByText('Architecture').click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(new RegExp(hub + '$'));
});

test('architecture pages have matching canonicals, breadcrumbs and working return links', async ({ page, request }) => {
  test.setTimeout(90000);
  const sitemap = await request.get('/sitemap.xml');
  expect(await sitemap.text()).toContain('https://www.william-purnell.com' + hub);

  for (const path of [hub, audit, detail]) {
    await page.goto(path);
    await expect(page.locator('main h1')).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://www.william-purnell.com' + path);
    const schemas = await page.locator('main script[type="application/ld+json"]').evaluateAll((nodes) =>
      nodes.map((node) => JSON.parse(node.textContent)),
    );
    const trail = schemas.find((schema) => schema['@type'] === 'BreadcrumbList');
    expect(trail.itemListElement[1].item).toBe('https://www.william-purnell.com' + hub);

    if (path === hub) {
      const faq = schemas.find((schema) => schema['@type'] === 'FAQPage');
      await expect(page.locator('summary')).toHaveCount(faq.mainEntity.length);
    } else {
      await expect(page.locator('main nav a[href="' + hub + '"]')).toBeVisible();
    }

    if (path === audit) {
      await expect(page.locator('#compare')).toHaveCount(1);
    }
  }
});

test('homepage and hub reflow at narrow, tablet and desktop widths', async ({ page }) => {
  for (const path of ['/', hub]) {
    await page.goto(path);

    for (const width of [320, 390, 640, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 840 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});
