import { expect, test } from '@playwright/test';

const origin = 'https://www.william-purnell.com';
const guides = [
  ['/resources/find-old-technical-drawings', 'demo', 'archive-search', 'A-502'],
  ['/resources/cost-of-finding-drawings', 'calculator', 'search-cost', '£34,500'],
];

test('resource index and guides have distinct metadata and usable mobile layouts', async ({ page, request }) => {
  const titles = new Set();
  const descriptions = new Set();

  for (const [path, anchor, image, example] of [['/resources', null, 'archive-search'], ...guides]) {
    await page.setViewportSize({ width: 320, height: 720 });
    const response = await page.goto(path);
    expect(response.status()).toBe(200);
    await expect(page.locator('main h1')).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', origin + path);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', origin + '/resources/' + image + '.png');
    titles.add(await page.title());
    descriptions.add(await page.locator('meta[name="description"]').getAttribute('content'));

    const schemas = await page.locator('script[type="application/ld+json"]').evaluateAll((scripts) =>
      scripts.map((script) => JSON.parse(script.textContent))
    );
    expect(schemas.find((schema) => schema['@type'] === 'BreadcrumbList').itemListElement.at(-1).item).toBe(origin + path);

    if (anchor) {
      const article = schemas.find((schema) => schema['@type'] === 'Article');
      expect(article.headline).toBe(await page.locator('main h1').textContent());
      expect(article.author.name).toBe('William Purnell');
      await expect(page.locator('main time')).toHaveAttribute('datetime', article.dateModified);
      await expect(page.locator('main')).toContainText(example);
      await expect(page.locator('main a[href="/services/technical-detail-search#' + anchor + '"]')).toBeVisible();
      await expect(page.locator('main a[href="/book/detail"]')).toHaveCount(1);
    } else {
      expect(schemas.find((schema) => schema['@type'] === 'CollectionPage').hasPart).toHaveLength(guides.length);
      for (const [href] of guides) {
        await expect(page.locator('main a[href="' + href + '"]')).toBeVisible();
      }
    }

    for (const img of await page.locator('main img').all()) {
      await img.scrollIntoViewIfNeeded();
      await expect(img).toHaveJSProperty('complete', true);
      expect(await img.evaluate((element) => element.naturalWidth)).toBeGreaterThan(0);
      await expect(img).toHaveAttribute('srcset', /640w/);
    }

    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 780 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }

  expect(titles.size).toBe(3);
  expect(descriptions.size).toBe(3);
  const csv = await page.locator('main a[download]').getAttribute('href');
  const log = await request.get(csv);
  expect(log.status()).toBe(200);
  expect((await log.text()).trim().split('\n')).toHaveLength(1);
  expect((await request.get('/resources/unknown-guide')).status()).toBe(404);
});

test('a consented guide visit retains its campaign into the demo', async ({ page }) => {
  await page.route('https://www.googletagmanager.com/**', (route) => route.fulfill({ body: '' }));
  await page.route('**/_vercel/insights/**', (route) => route.fulfill({ body: '' }));
  await page.goto(guides[0][0] + '?utm_campaign=drawing-guide');
  await page.getByText('Allow analytics').click();
  await page.getByRole('link', { name: 'Try the fictional archive' }).click();
  await expect(page.locator('#demo')).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('drawing-search-entry')))).toEqual({
    entry_page: guides[0][0],
    entry_campaign: 'drawing-guide',
  });
});
